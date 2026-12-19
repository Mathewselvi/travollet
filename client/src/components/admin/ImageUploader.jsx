import { useEffect, useId, useRef, useState } from 'react';
import ImageLinkField from './ImageLinkField';
import PhotoGrid from './PhotoGrid';
import { uploadImages } from '../../utils/upload';
import { toast } from '../../utils/toast';

const OPTION = 'block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2';

// Add photos in either of two ways (upload from the device, or paste an image URL), then arrange or
// remove them (see PhotoGrid).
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

  return (
    <div>
      {images.length > 0 && <PhotoGrid images={images} onChange={setImages} sortable={multiple} />}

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
