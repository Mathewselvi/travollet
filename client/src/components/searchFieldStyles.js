// The look of the fields in the home search card, shared with "Find my stay".
// One field of the home search card: an icon, then the label above the value. On laptops the
// fields sit in one row, split by short vertical lines. The tap area is the whole field.
export const fieldBox = (extra) => `relative flex items-center gap-3 rounded-xl px-2.5 py-2 transition-colors has-[:focus-visible]:bg-black/[0.04] lg:px-5 ${extra}`;
// The short line on a field's left (written out in full so the stylesheet includes it).
export const LINE_BEFORE = "before:absolute before:left-0 before:top-1/2 before:h-9 before:w-px before:-translate-y-1/2 before:bg-[#e4dfd7] before:content-['']";
export const LINE_BEFORE_MD = "md:before:absolute md:before:left-0 md:before:top-1/2 md:before:h-9 md:before:w-px md:before:-translate-y-1/2 md:before:bg-[#e4dfd7] md:before:content-['']";
// On the narrowest phones (under 360px) the icons step aside so a chosen date fits beside its
// neighbour in full.
export const FIELD_ICON = 'hidden h-5 w-5 shrink-0 text-[#1b1f1c] min-[360px]:block';
export const fieldLabel = 'block text-[13px] font-medium leading-tight text-[#202322] lg:text-xs lg:font-normal lg:text-[#7d7f7f]';
export const fieldInput = 'bare-field block h-8 w-full border-0 p-0 text-base font-medium text-[#141414] focus:outline-none lg:h-7 lg:text-[15px]';
