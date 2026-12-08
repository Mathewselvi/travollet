import { useId, useState } from 'react';
import { uploadImages } from '../../utils/upload';
import { handleImageError, optimizedImage } from '../../utils/images';
import { toast } from '../../utils/toast';

// Upload photos straight to Cloudinary (or paste a link), reorder and remove them.
// value: array of URLs (multiple) or a single URL string (single).
const ImageUploader = ({ value, onChange, multiple = true, hint }) => {
  const inputId = useId();
  const images = multiple ? (value || []) : (value ? [value] : []);
  const [progress, setProgress] = useState(null);
  const [link, setLink] = useState('');

  const setImages = (next) => onChange(multiple ? next : (next[next.length - 1] || ''));

  const upload = async (event) => {
    const files = event.target.files;
    if (!files?.length) return;
    try {
      const uploaded = await uploadImages(files, (done, total) => setProgress(`Uploading ${Math.min(done + 1, total)} of ${total}...`));
      setImages([...images, ...uploaded.map((u) => u.imageUrl)]);
      toast.success(`${uploaded.length} photo${uploaded.length > 1 ? 's' : ''} uploaded`);
    } catch (error) {
      toast.error(error);
    } finally {
      setProgress(null);
      event.target.value = '';
    }
  };

  const addLink = () => {
    const url = link.trim();
    if (!/^https:\/\/\S+$/i.test(url)) {
      toast.error('Paste a full image link starting with https://');
      return;
    }
    setImages([...images, url]);
    setLink('');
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

      <div className="flex flex-wrap items-center gap-4">
        <input id={inputId} type="file" accept="image/jpeg,image/png,image/webp" multiple={multiple} className="peer sr-only" onChange={upload} disabled={Boolean(progress)} />
        <label
          htmlFor={inputId}
          className={`cursor-pointer px-4 py-2 bg-gray-200 text-gray-700 text-xs font-bold uppercase tracking-wider rounded hover:bg-gray-300 transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-black ${progress ? 'opacity-50 pointer-events-none' : ''}`}
        >
          {progress || (multiple ? 'Upload Images from Device' : images.length ? 'Replace Image' : 'Upload Image from Device')}
        </label>
        <p className="text-xs text-gray-400">Supported formats: JPG, PNG, WEBP</p>
      </div>

      <div className="flex gap-2 mt-3">
        <input
          value={link}
          onChange={(e) => setLink(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              addLink();
            }
          }}
          placeholder="Or paste an image URL (https://...)"
          aria-label="Image URL"
          className="flex-1 min-w-0 px-4 py-2 bg-gray-50 border border-gray-200 rounded-lg focus:outline-none focus:border-black transition-colors text-black placeholder-gray-400"
        />
        <button type="button" onClick={addLink} className="px-5 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 transition-colors">Add</button>
      </div>
      <p className="mt-2 text-xs text-gray-400">
        {hint ? `${hint} ` : ''}{multiple ? 'The first photo is the cover. ' : ''}Large photos are resized automatically.
      </p>
    </div>
  );
};

export default ImageUploader;
