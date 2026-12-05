/** A shared primitive's first explicit semantic role owns its type tuple.
 * Legacy size/weight utilities and a second role cannot compete on that node.
 * Other elements, descendant/pseudo-element utilities and printable legacy
 * classes without an explicit role retain their normal Tailwind semantics.
 */
const role = /^ds-type-(?:page-title|section-title|body|label|table(?:-heading)?|metadata(?:-emphasis)?|control|record|badge|metric|emphasis)$/;
const typeUtility = /^(?:text-(?:xs|sm|base|lg|xl|[2-9]xl|page-title|section-title|body-ui|label-ui|table-ui|metadata-ui|control-ui|metric-ui)(?:\/[^\s]+)?|text-\[(?:length:|(?:\d|\.)|var\(--ds-type-)[^\]]*\]|font-(?:normal|medium|semibold|bold|black|extrabold|thin|light|extralight|sans|serif|mono|ui|display|\[[^\]]+\])|leading-[^\s]+|tracking-[^\s]+|uppercase|lowercase|capitalize|normal-case|\[(?:font(?:-size|-family|-weight)?|line-height|letter-spacing|text-transform):[^\]]+\])$/;

export function ownSemanticTypography(classes: string): string {
  const tokens = classes.trim().split(/\s+/).filter(Boolean);
  const owner = tokens.find(token => role.test(token));
  if (!owner) return classes;
  let retainedOwner = false;
  return tokens.filter(token => {
    if (role.test(token)) {
      if (token !== owner || retainedOwner) return false;
      retainedOwner = true;
      return true;
    }
    // Split modifiers outside bracketed arbitrary variants/properties.
    const parts = token.split(/:(?![^\[]*\])/);
    const utility = parts.pop()!.replace(/^!|!$/g, '');
    // Leave child selectors and pseudo-elements alone: they style another node.
    if (parts.some(part => /^(?:\[|\*|\*\*|before$|after$|placeholder$|file$|marker$|first-letter$|first-line$|selection$)/.test(part))) return true;
    return !role.test(utility) && !typeUtility.test(utility);
  }).join(' ');
}
