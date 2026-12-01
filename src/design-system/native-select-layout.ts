/** Keep external flex/grid sizing and margins on the select's frame.
 * The actual HTML select retains all typography, visual and focus utilities. */
export function splitNativeSelectLayout(classes: string) {
  const frame: string[] = [];
  const field: string[] = [];
  for (const token of classes.trim().split(/\s+/).filter(Boolean)) {
    const utility = token.split(/:(?![^\[]*\])/).at(-1)!.replace(/^!|!$/g, '');
    const layout = /^(?:-?m[trblxyse]?-.+|(?:w|min-w|max-w|basis|order|self|justify-self|col-span|row-span|col-start|col-end|row-start|row-end)-.+|(?:grow|shrink)(?:-.+)?|flex-(?:1|auto|initial|none|\[.+\]))$/.test(utility);
    (layout ? frame : field).push(token);
  }
  return { frame: frame.join(' '), field: field.join(' ') };
}
