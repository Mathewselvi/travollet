import { useId, useRef, useState } from 'react';
import PageLoader from '../ui/PageLoader';
import { adminAPI, galleryAPI } from '../../utils/api';
import { uploadImages } from '../../utils/upload';
import { confirmDialog } from '../../utils/confirm';
import { toast } from '../../utils/toast';
import { formatDate } from '../../utils/format';
import { handleImageError, optimizedImage } from '../../utils/images';
import useAsync from '../../utils/useAsync';

const loadImages = () => galleryAPI.getAllImages().then((r) => r.data);
const MAX_FILES = 20;

const AdminGallery = () => {
  const fileId = useId();
  const captionId = useId();
  const fileRef = useRef(null);
  const { data: images, loading, error, reload } = useAsync('gallery', loadImages);
  const [files, setFiles] = useState(null);
  const [caption, setCaption] = useState('');
  const [progress, setProgress] = useState(null);
  const canUpload = Boolean(files?.length) && !progress;

  const upload = async (event) => {
    event.preventDefault();
    if (!files?.length) return;
    if (files.length > MAX_FILES) {
      toast.error(`Please choose up to ${MAX_FILES} photos at a time.`);
      return;
    }
    try {
      const uploaded = await uploadImages(files, (done, total) => setProgress(`Uploading ${Math.min(done + 1, total)} of ${total}...`));
      await adminAPI.addGalleryImages(uploaded, caption);
      toast.success(`${uploaded.length} photo${uploaded.length > 1 ? 's' : ''} added to the gallery`);
      setCaption('');
      setFiles(null);
      if (fileRef.current) fileRef.current.value = '';
      reload();
    } catch (err) {
      toast.error(err);
    } finally {
      setProgress(null);
    }
  };

  const remove = async (image) => {
    if (!(await confirmDialog({ title: 'Delete this photo?', message: 'It is removed from the website and from your image storage.', confirmText: 'Delete', danger: true }))) return;
    try {
      await adminAPI.deleteImage(image._id);
      toast.success('Photo deleted');
      reload();
    } catch (err) {
      toast.error(err);
    }
  };

  return (
    <div className="max-w-7xl mx-auto md:p-8">
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-black mb-2">Gallery Management</h1>
        <p className="text-gray-500">Upload and manage images for the public gallery and the home page.</p>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 mb-8">
        <h2 className="text-xl font-bold mb-4">Upload New Images</h2>
        <form onSubmit={upload} className="flex flex-col md:flex-row gap-4 md:items-end">
          <div className="flex-1 w-full">
            <label htmlFor={fileId} className="block text-sm font-medium text-gray-700 mb-1">Select Images (Max {MAX_FILES})</label>
            <input
              id={fileId}
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              disabled={Boolean(progress)}
              onChange={(e) => setFiles(e.target.files)}
              className="block w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-semibold file:bg-gold file:text-white hover:file:bg-black file:cursor-pointer"
            />
          </div>
          <div className="flex-1 w-full">
            <label htmlFor={captionId} className="block text-sm font-medium text-gray-700 mb-1">Caption (Optional, applied to all)</label>
            <input
              id={captionId}
              type="text"
              value={caption}
              maxLength={200}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Enter image caption"
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-gold focus:border-transparent outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={!canUpload}
            className={`px-6 py-2 rounded-lg font-bold uppercase tracking-wider text-sm transition-all whitespace-nowrap ${canUpload ? 'bg-black text-white hover:bg-gray-800' : 'bg-gray-300 text-gray-500 cursor-not-allowed'}`}
          >
            {progress || 'Upload'}
          </button>
        </form>
      </div>

      {loading && !images ? <PageLoader fullScreen={false} /> : error ? (
        <p className="text-gray-600">Could not load the gallery. Please refresh the page.</p>
      ) : (
        <>
          <h2 className="text-xl font-bold mb-4">Existing Images ({images.length})</h2>
          {images.length === 0 ? (
            <div className="text-center py-12 bg-gray-50 rounded-xl border border-dashed border-gray-300 text-gray-400">No images in gallery yet.</div>
          ) : (
            <ul className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 md:gap-6">
              {images.map((image) => (
                <li key={image._id} className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden group">
                  <div className="relative aspect-square overflow-hidden bg-gray-100">
                    <img
                      src={optimizedImage(image.imageUrl, 500)}
                      alt={image.caption || 'Gallery photo'}
                      loading="lazy"
                      onError={handleImageError}
                      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                    <button
                      type="button"
                      onClick={() => remove(image)}
                      title="Delete Image"
                      aria-label={`Delete photo${image.caption ? `: ${image.caption}` : ''}`}
                      className="absolute top-2 right-2 p-2 bg-red-600 text-white rounded-full transition-opacity hover:bg-red-700 md:opacity-0 md:group-hover:opacity-100 focus:opacity-100"
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                    </button>
                  </div>
                  <div className="p-4">
                    <p className="text-sm font-medium text-gray-900 truncate">{image.caption || 'No Caption'}</p>
                    <p className="text-xs text-gray-500 mt-1">Uploaded: {formatDate(image.createdAt, { timeZone: 'Asia/Kolkata' })}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
};

export default AdminGallery;
