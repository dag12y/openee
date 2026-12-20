import type { CircuitDocument } from '../circuit/types';
import type { Edit } from './circuit-plan';
import type { Drawing } from './draw';

interface Editor {
  document: CircuitDocument;
  insert(drawing: Drawing): string;
  edit(edit: Edit): string;
  undoDrawing(): boolean;
}

// In-memory handoff only. A reload, copied link or browser Back cannot replay it.
let editor: Editor | undefined;
let pending: Drawing | undefined;

export function attachEditor(next: Editor, notify: (message: string, error: boolean) => void) {
  editor = next;
  if (pending) {
    const drawing = pending;
    pending = undefined;
    try { notify(next.insert(drawing), false); }
    catch (error) { notify(error instanceof Error ? error.message : 'Could not draw the circuit.', true); }
  }
  return () => { if (editor === next) editor = undefined; };
}

export function insertDrawing(drawing: Drawing) {
  if (editor) return editor.insert(drawing);
  if (location.hash.startsWith('#/labs/circuit-sandbox')) throw new Error('Wait for the circuit editor to finish loading.');
  pending = drawing;
  const route = '#/labs/circuit-sandbox';
  const cancel = () => {
    if (location.hash !== route) {
      if (pending === drawing) pending = undefined;
      window.removeEventListener('hashchange', cancel);
    }
  };
  window.addEventListener('hashchange', cancel);
  location.hash = route;
  return 'Opening Circuit Simulation…';
}

export function undoDrawing() {
  return editor?.undoDrawing() ?? false;
}

export function prepareEdit(edit: Edit) {
  if (!editor) throw new Error('Open Circuit Simulation and select a load first.');
  const before = editor;
  return () => {
    if (editor !== before) throw new Error('The circuit or selection changed. Please try again.');
    return before.edit(edit);
  };
}

export function analysisSnapshot() {
  const before = editor;
  if (!before) throw new Error('Wait for the circuit editor to load.');
  return {
    doc: before.document,
    check() {
      if (editor !== before) throw new Error('The circuit or selection changed. Please analyze it again.');
    },
    apply(edit: Edit) {
      this.check();
      return before.edit(edit);
    },
  };
}
