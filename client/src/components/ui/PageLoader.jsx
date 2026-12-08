const PageLoader = ({ label = 'Loading…', fullScreen = true }) => (
  <div className={`${fullScreen ? 'min-h-screen' : 'py-24'} flex flex-col items-center justify-center gap-4 bg-white`} role="status">
    <div className="h-10 w-10 rounded-full border-2 border-gray-200 border-t-black animate-spin" />
    <p className="text-sm text-gray-500">{label}</p>
  </div>
);

export default PageLoader;
