import { useEffect, useId, useRef, useState } from 'react';
import ImageLinkField from './ImageLinkField';
import { uploadImages } from '../../utils/upload';
import { handleImageError, optimizedImage } from '../../utils/images';
import { toast } from '../../utils/toast';

const OPTION = 'block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2';

// Add photos in either of two ways (upload from the device, or paste an image URL), reorder and
// remove them.
// value: array of URLs (multiple) or a single URL string (single).
const ImageUploader = ({ value, onChange, multiple = true, hint }) => {
  const inputId = useId();
  const images = multiple ? (value || []) : (value ? [value] : []);
  const [progress, setProgress] = useState(null);

  const setImages = (next) => onChange(multiple ? next : (next[next.length - 1] || ''));

  // A photo can take a while to arrive: it is added to the photos and the form as they are then.
  const add = (added) => setImages([...images, ...added.map((image) => image.imageUrl)]);
  const latest = useRef(add);
  useEffect(() => {
    latest.current = add;
  });

  const upload = async (event) => {
    const files = event.target.files;
    if (!files?.length) return;
    try {
      const uploaded = await uploadImages(files, (done, total) => setProgress(`Uploading ${Math.min(done + 1, total)} of ${total}...`));
      latest.current(uploaded);
      toast.success(`${uploaded.length} photo${uploaded.length > 1 ? 's' : ''} uploaded`);
    } catch (error) {
      toast.error(error);
    } finally {
      setProgress(null);
      event.target.value = '';
    }
  };

  const addLinks = (added) => {
    latest.current(added);
    toast.success(`${added.length} photo${added.length > 1 ? 's' : ''} added`);
  };

  const move = (index, delta) => {
    const next = [...images];
    const target = index + delta;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    setImages(next);
  };

  return (
    <div>
      {images.length > 0 && (
        <ul className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 mb-4">
          {images.map((src, index) => (
            <li key={`${src}-${index}`} className="relative rounded-lg overflow-hidden border border-gray-200 bg-gray-50">
              <img src={optimizedImage(src, 400)} alt={`Photo ${index + 1}`} className="w-full aspect-[4/3] object-cover" onError={handleImageError} />
              {multiple && index === 0 && <span className="absolute top-1 left-1 bg-black text-white text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded">Cover</span>}
              <div className="absolute inset-x-0 bottom-0 flex justify-between bg-black/60 text-white text-xs">
                {multiple ? (
                  <span className="flex">
                    <button type="button" onClick={() => move(index, -1)} disabled={index === 0} className="px-2 py-1 disabled:opacity-30" aria-label={`Move photo ${index + 1} left`}>←</button>
                    <button type="button" onClick={() => move(index, 1)} disabled={index === images.length - 1} className="px-2 py-1 disabled:opacity-30" aria-label={`Move photo ${index + 1} right`}>→</button>
                  </span>
                ) : <span />}
                <button type="button" onClick={() => setImages(images.filter((_, i) => i !== index))} className="px-2 py-1 font-bold" aria-label={`Remove photo ${index + 1}`}>Remove</button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 border border-gray-200 rounded-lg bg-gray-50 divide-y md:divide-y-0 md:divide-x divide-gray-200">
        <div className="p-4">
          <p className={OPTION}>Option 1: Upload {multiple ? 'Images' : 'Image'}</p>
          <input id={inputId} type="file" accept="image/jpeg,image/png,image/webp" multiple={multiple} className="peer sr-only" onChange={upload} disabled={Boolean(progress)} />
          <label
            htmlFor={inputId}
            className={`inline-block cursor-pointer px-4 py-2.5 bg-gray-200 text-gray-700 text-xs font-bold uppercase tracking-wider rounded-lg hover:bg-gray-300 transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-black ${progress ? 'opacity-50 pointer-events-none' : ''}`}
          >
            {progress || (multiple ? 'Upload Images from Device' : images.length ? 'Replace Image' : 'Upload Image from Device')}
          </label>
          <p className="mt-2 text-xs text-gray-400">JPG, PNG or WEBP</p>
        </div>
        <div className="p-4">
          <ImageLinkField label="Option 2: Image URL" labelClass={OPTION} multiple={multiple} onImages={addLinks} />
          <p className="mt-2 text-xs text-gray-400">Press and hold a photo online (or right-click it), choose &quot;Copy image address&quot; and paste it here.</p>
        </div>
      </div>
      <p className="mt-2 text-xs text-gray-400">
        {hint ? `${hint} ` : ''}{multiple ? 'The first photo is the cover. ' : ''}Large photos are resized automatically.
      </p>
    </div>
  );
};

export default ImageUploader;
