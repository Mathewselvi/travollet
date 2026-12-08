import { useId, useState } from 'react';
import { useContent } from '../../context/hooks';
import PageLoader from '../ui/PageLoader';
import { contentAPI } from '../../utils/api';
import { uploadImages } from '../../utils/upload';
import { toast } from '../../utils/toast';
import { handleImageError, optimizedImage } from '../../utils/images';
import useAsync from '../../utils/useAsync';

const loadContent = () => contentAPI.getAllContent().then((r) => r.data);

// Same order as the website: home page first, then sign-in pages, main pages and categories.
const KEY_ORDER = [
  'home_hero_bg', 'home_service_stays', 'home_service_jeep', 'home_service_packages', 'home_service_bikes', 'home_category_basic', 'home_category_premium', 'home_category_luxury', 'home_philosophy_bg',
  'login_hero_bg', 'register_hero_bg',
  'destinations_hero_bg', 'packages_hero_bg', 'customize_hero_bg', 'gallery_hero_bg', 'experiences_hero_bg', 'about_hero_bg', 'contact_hero_bg',
  'category_basic_hero', 'category_premium_hero', 'category_luxury_hero'
];
const rank = (key) => {
  const index = KEY_ORDER.indexOf(key);
  return index === -1 ? KEY_ORDER.length : index;
};

const Slot = ({ item, onSaved }) => {
  const inputId = useId();
  const [busy, setBusy] = useState(false);

  const change = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setBusy(true);
    try {
      const [uploaded] = await uploadImages([file]);
      await contentAPI.updateContent(item.key, uploaded.imageUrl);
      toast.success(`${item.label} updated`);
      onSaved();
    } catch (error) {
      toast.error(error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bg-gray-50 p-4 rounded-xl border border-gray-100">
      <div className="relative aspect-video bg-gray-200 rounded-lg overflow-hidden mb-4 group">
        {item.imageUrl ? (
          <img src={optimizedImage(item.imageUrl, 700)} alt="" className="w-full h-full object-cover" onError={handleImageError} />
        ) : (
          <div className="w-full h-full grid place-items-center text-xs font-bold uppercase tracking-wider text-gray-400">No image yet</div>
        )}
        <div className={`absolute inset-0 bg-black/50 flex items-center justify-center transition-opacity ${busy ? 'opacity-100' : 'md:opacity-0 md:group-hover:opacity-100 md:focus-within:opacity-100'}`}>
          <input id={inputId} type="file" accept="image/jpeg,image/png,image/webp" className="peer sr-only" onChange={change} disabled={busy} />
          <label htmlFor={inputId} className="cursor-pointer bg-white text-black px-4 py-2 rounded-lg font-medium hover:bg-gold transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-gold">
            {busy ? 'Uploading...' : 'Change Image'}<span className="sr-only">: {item.label}</span>
          </label>
        </div>
      </div>
      <h3 className="font-bold text-black">{item.label}</h3>
      {item.description && <p className="text-xs text-gray-500 mt-1">{item.description}</p>}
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

  const sections = [...items]
    .sort((a, b) => rank(a.key) - rank(b.key))
    .reduce((acc, item) => {
      (acc[item.section] = acc[item.section] || []).push(item);
      return acc;
    }, {});

  return (
    <div className="max-w-7xl mx-auto">
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6 md:p-8">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 mb-8">
          <div>
            <h1 className="text-2xl font-bold font-serif mb-6 text-black">Site Content Management</h1>
            <p className="text-gray-500">Update static images across the website. Hover over a photo and choose Change Image.</p>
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

        {items.length === 0 ? (
          <p className="text-gray-500">No image slots yet. Press &quot;Add Missing Image Slots&quot; to create them.</p>
        ) : (
          <div className="space-y-12">
            {Object.entries(sections).map(([section, list]) => (
              <section key={section}>
                <h2 className="text-lg font-bold uppercase tracking-wider text-gray-400 mb-6 border-b pb-2">{section}</h2>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
                  {list.map((item) => <Slot key={item.key} item={item} onSaved={saved} />)}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default AdminSiteContent;
