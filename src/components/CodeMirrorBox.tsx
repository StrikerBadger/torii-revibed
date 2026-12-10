import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { css } from '@codemirror/lang-css';
import { html } from '@codemirror/lang-html';
import { javascript } from '@codemirror/lang-javascript';
import { python } from '@codemirror/lang-python';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { Compartment, EditorState, RangeSetBuilder, StateEffect, StateField } from '@codemirror/state';
import { Decoration, EditorView, highlightActiveLine, highlightActiveLineGutter, keymap, lineNumbers } from '@codemirror/view';
import { tags } from '@lezer/highlight';
import { useEffect, useRef } from 'react';
import type { Language } from '../engine/types';

export interface CodeMirrorBoxProps {
  value: string;
  language: Language;
  theme: 'light' | 'dark';
  readOnly?: boolean;
  showLineNumbers?: boolean;
  firstLineNumber?: number;
  lineClasses?: Record<number, string>;
  onChange?: (nextValue: string) => void;
  onSelectionLinesChange?: (startLine: number, endLine: number, nonEmpty: boolean) => void;
  onFocus?: () => void;
  className?: string;
}

const lightHighlight = HighlightStyle.define([
  { tag: tags.keyword, color: '#b42318', fontWeight: '600' },
  { tag: [tags.name, tags.deleted, tags.character, tags.macroName], color: '#1c1917' },
  { tag: [tags.function(tags.variableName), tags.labelName], color: '#1d4ed8' },
  { tag: [tags.color, tags.constant(tags.name), tags.standard(tags.name)], color: '#0369a1' },
  { tag: [tags.definition(tags.name), tags.separator], color: '#1c1917' },
  { tag: [tags.className, tags.typeName], color: '#9a3412', fontWeight: '600' },
  { tag: [tags.number, tags.bool, tags.null], color: '#0f766e' },
  { tag: [tags.string, tags.special(tags.string)], color: '#047857' },
  { tag: tags.comment, color: '#8c857b', fontStyle: 'italic' },
  { tag: tags.operator, color: '#57534e' },
  { tag: tags.tagName, color: '#b42318' },
  { tag: tags.attributeName, color: '#1d4ed8' },
]);

const darkHighlight = HighlightStyle.define([
  { tag: tags.keyword, color: '#f28b79', fontWeight: '600' },
  { tag: [tags.name, tags.deleted, tags.character, tags.macroName], color: '#f2efe9' },
  { tag: [tags.function(tags.variableName), tags.labelName], color: '#93c5fd' },
  { tag: [tags.color, tags.constant(tags.name), tags.standard(tags.name)], color: '#7dd3fc' },
  { tag: [tags.definition(tags.name), tags.separator], color: '#f2efe9' },
  { tag: [tags.className, tags.typeName], color: '#fdba74', fontWeight: '600' },
  { tag: [tags.number, tags.bool, tags.null], color: '#5eead4' },
  { tag: [tags.string, tags.special(tags.string)], color: '#6ee7b7' },
  { tag: tags.comment, color: '#857f74', fontStyle: 'italic' },
  { tag: tags.operator, color: '#b8b2a7' },
  { tag: tags.tagName, color: '#f28b79' },
  { tag: tags.attributeName, color: '#93c5fd' },
]);

const lightEditorTheme = EditorView.theme(
  {
    '.cm-content': { caretColor: '#1c1917' },
    '.cm-cursor, .cm-dropCursor': { borderLeftColor: '#1c1917', borderLeftWidth: '2px' },
    '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': {
      backgroundColor: 'rgba(37, 99, 235, 0.22)',
    },
  },
  { dark: false }
);

const darkEditorTheme = EditorView.theme(
  {
    '.cm-content': { caretColor: '#f8fafc' },
    '.cm-cursor, .cm-dropCursor': { borderLeftColor: '#f8fafc', borderLeftWidth: '2px' },
    '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': {
      backgroundColor: 'rgba(96, 165, 250, 0.32)',
    },
  },
  { dark: true }
);

function getLangExtension(language: Language) {
  switch (language) {
    case 'python':
      return python();
    case 'javascript':
      return javascript();
    case 'html':
      return html();
    case 'css':
      return css();
  }
}

const setLineClassesEffect = StateEffect.define<Record<number, string>>();

const lineClassesField = StateField.define({
  create() {
    return Decoration.none;
  },
  update(decos, tr) {
    for (const eff of tr.effects) {
      if (eff.is(setLineClassesEffect)) {
        const builder = new RangeSetBuilder<Decoration>();
        const entries = Object.entries(eff.value)
          .map(([ln, cls]) => [Number(ln), cls] as const)
          .filter(([ln]) => ln >= 1 && ln <= tr.state.doc.lines)
          .sort((a, b) => a[0] - b[0]);
        for (const [ln, cls] of entries) {
          const line = tr.state.doc.line(ln);
          builder.add(line.from, line.from, Decoration.line({ class: cls }));
        }
        return builder.finish();
      }
    }
    return decos.map(tr.changes);
  },
  provide: (f) => EditorView.decorations.from(f),
});

export function CodeMirrorBox({
  value,
  language,
  theme,
  readOnly = false,
  showLineNumbers = true,
  firstLineNumber = 1,
  lineClasses,
  onChange,
  onSelectionLinesChange,
  onFocus,
  className,
}: CodeMirrorBoxProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const langComp = useRef(new Compartment());
  const themeComp = useRef(new Compartment());
  const readOnlyComp = useRef(new Compartment());
  const lineNumComp = useRef(new Compartment());
  const isExternalSync = useRef(false);

  const callbacksRef = useRef({ onChange, onSelectionLinesChange, onFocus });
  useEffect(() => {
    callbacksRef.current = { onChange, onSelectionLinesChange, onFocus };
  }, [onChange, onSelectionLinesChange, onFocus]);

  useEffect(() => {
    if (!containerRef.current) return;

    const lineNumberExt = showLineNumbers
      ? lineNumbers({
          formatNumber: (n) => String(n + firstLineNumber - 1),
        })
      : [];

    const state = EditorState.create({
      doc: value,
      extensions: [
        lineNumComp.current.of(lineNumberExt),
        history(),
        keymap.of([indentWithTab, ...defaultKeymap, ...historyKeymap]),
        langComp.current.of(getLangExtension(language)),
        themeComp.current.of([
          theme === 'dark' ? darkEditorTheme : lightEditorTheme,
          syntaxHighlighting(theme === 'dark' ? darkHighlight : lightHighlight),
        ]),
        readOnlyComp.current.of(EditorState.readOnly.of(readOnly)),
        highlightActiveLine(),
        highlightActiveLineGutter(),
        lineClassesField,
        EditorView.updateListener.of((update) => {
          if (update.docChanged && !isExternalSync.current) {
            callbacksRef.current.onChange?.(update.state.doc.toString());
          }
          if (update.selectionSet || update.docChanged) {
            const sel = update.state.selection.main;
            const startLine = update.state.doc.lineAt(sel.from).number;
            const endPos = sel.to > sel.from && update.state.doc.lineAt(sel.to).from === sel.to ? sel.to - 1 : sel.to;
            const endLine = update.state.doc.lineAt(Math.max(sel.from, endPos)).number;
            callbacksRef.current.onSelectionLinesChange?.(startLine, endLine, !sel.empty);
          }
          if (update.focusChanged && update.view.hasFocus) {
            callbacksRef.current.onFocus?.();
          }
        }),
      ],
    });

    const view = new EditorView({ state, parent: containerRef.current });
    viewRef.current = view;

    if (lineClasses) {
      view.dispatch({ effects: setLineClassesEffect.of(lineClasses) });
    }

    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // Mount once; updates synced via effects below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync external text changes cleanly
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (current !== value) {
      isExternalSync.current = true;
      const sel = view.state.selection.main;
      const anchor = Math.min(sel.anchor, value.length);
      const head = Math.min(sel.head, value.length);
      view.dispatch({
        changes: { from: 0, to: current.length, insert: value },
        selection: { anchor, head },
      });
      isExternalSync.current = false;
    }
  }, [value]);

  // Sync language
  useEffect(() => {
    viewRef.current?.dispatch({
      effects: langComp.current.reconfigure(getLangExtension(language)),
    });
  }, [language]);

  // Sync theme
  useEffect(() => {
    viewRef.current?.dispatch({
      effects: themeComp.current.reconfigure([
        theme === 'dark' ? darkEditorTheme : lightEditorTheme,
        syntaxHighlighting(theme === 'dark' ? darkHighlight : lightHighlight),
      ]),
    });
  }, [theme]);

  // Sync readOnly
  useEffect(() => {
    viewRef.current?.dispatch({
      effects: readOnlyComp.current.reconfigure(EditorState.readOnly.of(readOnly)),
    });
  }, [readOnly]);

  // Sync firstLineNumber
  useEffect(() => {
    const lineNumberExt = showLineNumbers
      ? lineNumbers({ formatNumber: (n) => String(n + firstLineNumber - 1) })
      : [];
    viewRef.current?.dispatch({
      effects: lineNumComp.current.reconfigure(lineNumberExt),
    });
  }, [showLineNumbers, firstLineNumber]);

  // Sync line decorations
  useEffect(() => {
    if (viewRef.current && lineClasses) {
      viewRef.current.dispatch({ effects: setLineClassesEffect.of(lineClasses) });
    }
  }, [lineClasses, value]);

  return <div ref={containerRef} className={className} />;
}
