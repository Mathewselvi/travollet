import { useId, useState } from 'react';
import { addImageLinks, linkProblem, LINKED_NOTE } from '../../utils/upload';
import { toast } from '../../utils/toast';

const BOX = 'flex-1 min-w-0 px-4 py-2 bg-white border border-gray-200 rounded-lg focus:outline-none focus:border-black transition-colors text-base md:text-sm text-black placeholder-gray-400';

// Add photos by their address on the internet. Pasting a link adds it straight away; a typed one
// is added with the button or Enter. `multiple` takes several links, one per line.
// `onImages(images)` gets [{ imageUrl, publicId }] and may return a promise.
const ImageLinkField = ({ label, labelClass, multiple = false, action = 'Add', disabled = false, onImages }) => {
  const id = useId();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  const add = async (links) => {
    setBusy(true);
    try {
      const { images, failed } = await addImageLinks(links);
      if (images.length) {
        await onImages(images);
        if (images.some((image) => image.linked)) toast.info(LINKED_NOTE, { duration: 8000 });
      }
      setText(failed.join('\n'));
      if (failed.length) toast.error(linkProblem(failed));
    } catch (error) {
      toast.error(error);
    } finally {
      setBusy(false);
    }
  };

  const paste = (event) => {
    const pasted = event.clipboardData.getData('text').trim();
    if (text.trim() || !/^(https?:\/\/|data:image\/)/i.test(pasted)) return;
    event.preventDefault();
    setText(pasted);
    add(pasted);
  };
  const typed = (event) => {
    if (event.key !== 'Enter' || event.shiftKey) return;
    event.preventDefault();
    if (!busy) add(text);
  };

  const common = {
    id,
    value: text,
    disabled: busy || disabled,
    placeholder: multiple ? 'https://… (one link per line)' : 'https://…',
    onChange: (event) => setText(event.target.value),
    onPaste: paste,
    onKeyDown: typed
  };
  return (
    <div>
      <label htmlFor={id} className={labelClass}>{label}</label>
      <div className="flex items-start gap-2">
        {multiple
          ? <textarea rows={2} {...common} className={`${BOX} resize-y max-h-40`} />
          : <input type="text" inputMode="url" {...common} className={BOX} />}
        <button type="button" onClick={() => add(text)} disabled={busy || disabled} className="shrink-0 px-4 py-2.5 bg-black text-white text-xs font-bold uppercase tracking-wider rounded-lg hover:bg-gold hover:text-black transition-colors disabled:opacity-50">
          {busy ? 'Adding…' : action}
        </button>
      </div>
    </div>
  );
};

export default ImageLinkField;
