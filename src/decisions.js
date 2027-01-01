import { load, save } from './checkpoint.js';
import { carryEvidence } from './evidence.js';
import { maskLine } from './redact.js';
import { scan } from './scan.js';

export function revise(root, reference, flags) {
  const match = /^([a-f0-9]{12}):([1-9]|[12]\d|30)$/.exec(reference ?? '');
  if (!match || flags.decision?.length !== 1 || !flags.because?.trim()) {
    throw Error('Use revise ID:1 --decision "new choice" --because "reason".');
  }
  const [, from, number] = match;
  const slot = Number(number);
  const latest = load(root);
  if (latest.id !== from) throw Error('The latest checkpoint changed. Review it before revising.');
  const original = latest.notes.decision?.[slot-1];
  if (!original?.trim()) throw Error('No decision at that position.');
  const replacement = maskLine(flags.decision[0]).trim();
  const reason = maskLine(flags.because).trim();
  if (!replacement || !reason || replacement.length > 200 || reason.length > 200) {
    throw Error('Use a choice and a reason of 1 to 200 characters each.');
  }
  if (latest.notes.decision.some(text => maskLine(text).trim() === replacement)) {
    throw Error('Choose a new decision that differs from existing decisions.');
  }
  const {files,branch} = scan(root);
  if ((latest.branch ?? null) !== (branch || null)) throw Error('Switch back to the saved branch before revising.');
  const notes = {...latest.notes,decision:[...latest.notes.decision]};
  notes.decision[slot-1] = replacement;
  if (flags.preview) return JSON.stringify({from,slot,previous:maskLine(original),replacement,reason},null,2);
  const evidence = carryEvidence(latest,notes,files);
  const id = save(root,files,notes,branch,false,evidence,{from,slot,reason});
  return 'Replaced decision ' + slot + ' from ' + from + ' in checkpoint [' + id + ']. Editable notes were left unchanged.';
}
