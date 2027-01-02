import { useEffect, useId, useState } from 'react';
import { useContent } from '../../context/hooks';
import ImageLinkField from './ImageLinkField';
import PageLoader from '../ui/PageLoader';
import { contentAPI } from '../../utils/api';
import { uploadImages, uploadVideo } from '../../utils/upload';
import { confirmDialog } from '../../utils/confirm';
import { toast } from '../../utils/toast';
import { handleImageError, heroVideo, optimizedImage } from '../../utils/images';
import useAsync from '../../utils/useAsync';

const loadContent = () => contentAPI.getAllContent().then((r) => r.data);

// Same order as the website: home page first, then sign-in pages, main pages and categories.
const KEY_ORDER = [
  'home_hero_bg', 'home_service_stays', 'home_service_jeep', 'home_service_packages', 'home_service_bikes', 'home_category_basic', 'home_category_premium', 'home_category_luxury', 'home_philosophy_bg',
  'intro_photo_1', 'intro_photo_2', 'intro_photo_3', 'intro_photo_4', 'intro_photo_5', 'intro_photo_6',
  'login_hero_bg', 'register_hero_bg',
  'destinations_hero_bg', 'packages_hero_bg', 'customize_hero_bg', 'gallery_hero_bg', 'experiences_hero_bg', 'about_hero_bg', 'contact_hero_bg',
  'category_basic_hero', 'category_premium_hero', 'category_luxury_hero'
];
const rank = (key) => {
  const index = KEY_ORDER.indexOf(key);
  return index === -1 ? KEY_ORDER.length : index;
};

const BUTTON = 'px-4 py-2 bg-gray-200 text-gray-700 text-xs font-bold uppercase tracking-wider rounded hover:bg-gray-300 transition-colors';
const FILE_BUTTON = `inline-block cursor-pointer ${BUTTON} peer-focus-visible:ring-2 peer-focus-visible:ring-black`;

// One picture of the website, changed by uploading a photo or pasting an image URL.
const Slot = ({ item, onSaved }) => {
  const inputId = useId();
  const [busy, setBusy] = useState(false);
  const [linking, setLinking] = useState(false);

  const save = async (imageUrl) => {
    await contentAPI.updateContent(item.key, imageUrl);
    toast.success(`${item.label} updated`);
    setLinking(false);
    onSaved();
  };

  const change = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setBusy(true);
    try {
      const [uploaded] = await uploadImages([file]);
      await save(uploaded.imageUrl);
    } catch (error) {
      toast.error(error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bg-gray-50 p-4 rounded-xl border border-gray-100">
      <div className="relative aspect-video bg-gray-200 rounded-lg overflow-hidden mb-4">
        {item.imageUrl ? (
          <img src={optimizedImage(item.imageUrl, 700)} alt="" className="w-full h-full object-cover" onError={handleImageError} />
        ) : (
          <div className="w-full h-full grid place-items-center text-xs font-bold uppercase tracking-wider text-gray-400">No image yet</div>
        )}
        {busy && <div className="absolute inset-0 bg-black/50 grid place-items-center text-sm font-bold text-white" role="status">Uploading...</div>}
      </div>
      <h3 className="font-bold text-black">{item.label}</h3>
      {item.description && <p className="text-xs text-gray-500 mt-1">{item.description}</p>}
      <div className="flex flex-wrap items-center gap-2 mt-3">
        <input id={inputId} type="file" accept="image/jpeg,image/png,image/webp" className="peer sr-only" onChange={change} disabled={busy} />
        <label htmlFor={inputId} className={`${FILE_BUTTON} ${busy ? 'opacity-50 pointer-events-none' : ''}`}>
          Upload Image<span className="sr-only">: {item.label}</span>
        </label>
        <button type="button" onClick={() => setLinking(!linking)} aria-expanded={linking} disabled={busy} className={`${BUTTON} disabled:opacity-50`}>
          Image URL<span className="sr-only">: {item.label}</span>
        </button>
      </div>
      {linking && (
        <div className="mt-3">
          <ImageLinkField label="Paste the image URL" labelClass="block text-xs text-gray-500 mb-1" action="Use" disabled={busy} onImages={([image]) => save(image.imageUrl)} />
        </div>
      )}
    </div>
  );
};

// The home page banner video: optional, so it can be removed again (the photo then shows).
const VIDEO_KEY = 'home_hero_video';
const RETRY_EVERY = 15000;
const MAX_TRIES = 40; // about ten minutes

const VideoSlot = ({ item, onSaved }) => {
  const inputId = useId();
  const [progress, setProgress] = useState(null);
  const [removing, setRemoving] = useState(false);
  // Cloudinary prepares a new video for a minute or two: the preview tries again until it plays.
  const [tries, setTries] = useState({ url: '', count: 0, waiting: false });
  const url = item?.imageUrl || '';
  const attempt = tries.url === url ? tries : { url, count: 0, waiting: false };
  const busy = progress !== null || removing;

  useEffect(() => {
    if (!attempt.waiting || attempt.count >= MAX_TRIES) return undefined;
    const timer = setTimeout(() => setTries({ url, count: attempt.count + 1, waiting: false }), RETRY_EVERY);
    return () => clearTimeout(timer);
  }, [url, attempt.waiting, attempt.count]);

  const change = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setProgress(0);
    try {
      const { videoUrl } = await uploadVideo(file, setProgress);
      await contentAPI.updateContent(VIDEO_KEY, videoUrl);
      toast.success('Home page video uploaded. It starts playing on the website once it is ready, usually within a few minutes.');
      onSaved();
    } catch (error) {
      toast.error(error);
    } finally {
      setProgress(null);
    }
  };

  const remove = async () => {
    if (!(await confirmDialog({ title: 'Remove the home page video?', message: 'The home page shows the main banner photo again, and the video is deleted from your image storage.', confirmText: 'Remove', danger: true }))) return;
    setRemoving(true);
    try {
      await contentAPI.removeContent(VIDEO_KEY);
      toast.success('Home page video removed');
      onSaved();
    } catch (error) {
      toast.error(error);
    } finally {
      setRemoving(false);
    }
  };

  const label = progress !== null ? `Uploading ${Math.round(progress * 100)}%` : url ? 'Change Video' : 'Upload Video';
  return (
    <div className="bg-gray-50 p-4 rounded-xl border border-gray-100">
      <div className="relative aspect-video bg-gray-200 rounded-lg overflow-hidden mb-4">
        {url && !attempt.waiting ? (
          <video
            key={`${url}#${attempt.count}`}
            src={heroVideo(url, true)}
            autoPlay
            muted
            loop
            playsInline
            disablePictureInPicture
            aria-label="Home page video preview"
            onError={() => setTries({ url, count: attempt.count, waiting: true })}
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="w-full h-full grid place-items-center px-6 text-center text-xs font-bold uppercase tracking-wider text-gray-400">
            {!url ? 'No video: the banner photo is shown' : attempt.count < MAX_TRIES ? 'Preparing the video. This preview starts by itself.' : 'Still not ready. Refresh this page later or upload the video again.'}
          </div>
        )}
        {progress !== null && (
          <div className="absolute inset-x-0 bottom-0 h-1 bg-white/30" role="progressbar" aria-label="Video upload" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
            <div className="h-full bg-gold transition-[width]" style={{ width: `${progress * 100}%` }} />
          </div>
        )}
      </div>
      <h3 className="font-bold text-black">Home: main banner video</h3>
      <p className="text-xs text-gray-500 mt-1">
        Plays over the main banner photo, muted and on a loop. MP4, MOV or WEBM up to 100 MB; a short clip
        (10 to 30 seconds) loads fastest. Visitors who prefer less motion or save mobile data see the photo.
      </p>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mt-3">
        <span>
          <input id={inputId} type="file" accept="video/mp4,video/quicktime,video/webm,video/x-m4v,.mp4,.mov,.webm,.m4v" className="peer sr-only" onChange={change} disabled={busy} />
          <label htmlFor={inputId} className={`${FILE_BUTTON} ${busy ? 'opacity-50 pointer-events-none' : ''}`}>
            {label}<span className="sr-only">: Home page video</span>
          </label>
        </span>
        {url && (
          <button type="button" onClick={remove} disabled={busy} className="text-xs font-bold uppercase tracking-wider text-red-600 hover:text-red-800 disabled:opacity-50">
            {removing ? 'Removing...' : 'Remove Video'}
          </button>
        )}
      </div>
    </div>
  );
};

const AdminSiteContent = () => {
  const { refreshContent } = useContent();
  const { data: items, loading, error, reload } = useAsync('content', loadContent);
  const [initialising, setInitialising] = useState(false);

  const saved = () => {
    reload();
    refreshContent();
  };

  const initialise = async () => {
    setInitialising(true);
    try {
      const { data } = await contentAPI.initialize();
      toast.success(data.message);
      saved();
    } catch (err) {
      toast.error(err);
    } finally {
      setInitialising(false);
    }
  };

  if (loading && !items) return <PageLoader fullScreen={false} />;
  if (error) return <p className="text-gray-600">Could not load the site images. Please refresh the page.</p>;

  const video = items.find((item) => item.key === VIDEO_KEY);
  const images = items.filter((item) => item.key !== VIDEO_KEY);
  // The video is the first card of the home page section, even before any image slot exists.
  const sections = [...images]
    .sort((a, b) => rank(a.key) - rank(b.key))
    .reduce((acc, item) => {
      (acc[item.section] = acc[item.section] || []).push(item);
      return acc;
    }, { 'Home Page': [] });

  return (
    <div className="max-w-7xl mx-auto">
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6 md:p-8">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 mb-8">
          <div>
            <h1 className="text-2xl font-bold font-serif mb-6 text-black">Site Content Management</h1>
            <p className="text-gray-500">Change the photos across the website: upload one, or paste an image URL. The home page banner can also play a video.</p>
          </div>
          <button
            type="button"
            onClick={initialise}
            disabled={initialising}
            className="self-start px-4 py-2 border border-gray-200 text-gray-600 text-xs font-bold uppercase tracking-wider rounded-lg hover:bg-gray-50 transition-colors disabled:opacity-50"
          >
            {initialising ? 'Adding...' : 'Add Missing Image Slots'}
          </button>
        </div>

        <div className="space-y-12">
          {Object.entries(sections).map(([section, list]) => (
            <section key={section}>
              <h2 className="text-lg font-bold uppercase tracking-wider text-gray-400 mb-6 border-b pb-2">{section}</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
                {section === 'Home Page' && <VideoSlot item={video} onSaved={saved} />}
                {list.map((item) => <Slot key={item.key} item={item} onSaved={saved} />)}
              </div>
            </section>
          ))}
          {images.length === 0 && <p className="text-gray-500">No image slots yet. Press &quot;Add Missing Image Slots&quot; to create them.</p>}
        </div>
      </div>
    </div>
  );
};

export default AdminSiteContent;
