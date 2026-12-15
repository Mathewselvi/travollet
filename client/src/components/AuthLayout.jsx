import { useContent } from '../context/hooks';
import { hideBrokenImage, optimizedImage } from '../utils/images';
import PasswordInput from './common/PasswordInput';

const inputClass = 'w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-black focus:border-transparent outline-none transition-all text-black';

// The original sign-in look: a photo on the left (large screens), the form on the right.
// variant "center": text in the middle of the photo (sign in); "bottom": large text at the bottom (register).
const AuthLayout = ({ imageKey, fallbackImage, variant = 'center', heading, text, children }) => {
  const { content, loading } = useContent();
  const image = loading ? null : optimizedImage(content[imageKey] || fallbackImage, 1500);

  return (
    <div className="min-h-screen flex">
      <div className="hidden lg:block w-1/2 relative bg-black">
        {image && (
          <img
            src={image}
            alt=""
            onError={hideBrokenImage}
            className={`absolute inset-0 w-full h-full object-cover ${variant === 'bottom' ? 'opacity-80' : ''}`}
          />
        )}
        {variant === 'bottom' ? (
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/20 flex flex-col justify-end p-16 text-white">
            <h2 className="text-5xl font-bold font-serif mb-6 leading-tight">{heading}</h2>
            <p className="text-xl font-light tracking-wider max-w-md opacity-90">{text}</p>
          </div>
        ) : (
          <div className="absolute inset-0 bg-black/40 flex items-center justify-center">
            <div className="text-center text-white p-12">
              <h2 className="text-4xl font-bold font-serif mb-6 tracking-wide">{heading}</h2>
              <p className="text-xl font-light tracking-wider max-w-md mx-auto">{text}</p>
            </div>
          </div>
        )}
      </div>

      <div className="w-full lg:w-1/2 flex items-center justify-center px-8 pt-28 pb-12 lg:pt-32 bg-white">
        <div className="max-w-md w-full">{children}</div>
      </div>
    </div>
  );
};

export const AuthHeading = ({ title, subtitle }) => (
  <div className="mb-10">
    <h1 className="text-3xl font-bold text-black mb-2 font-serif">{title}</h1>
    {subtitle && <p className="text-gray-500">{subtitle}</p>}
  </div>
);

export const AuthError = ({ children }) => (children ? (
  <div role="alert" className="mb-6 p-4 bg-red-50 border border-red-200 text-red-600 rounded-lg text-sm">{children}</div>
) : null);

export const AuthNotice = ({ children }) => (
  <div role="status" className="mb-6 p-4 bg-green-50 border border-green-200 text-green-700 rounded-lg text-sm">{children}</div>
);

// Label (with an optional link on the right, e.g. "Forgot password?"), input and hint.
export const AuthField = ({ id, label, aside, hint, tight = false, ...input }) => (
  <div>
    <div className={`flex justify-between items-center ${tight ? 'mb-1' : 'mb-2'}`}>
      <label htmlFor={id} className="block text-sm font-medium text-gray-700">{label}</label>
      {aside}
    </div>
    {input.type === 'password'
      ? <PasswordInput id={id} aria-describedby={hint ? `${id}-hint` : undefined} {...input} className={inputClass} />
      : <input id={id} aria-describedby={hint ? `${id}-hint` : undefined} {...input} className={inputClass} />}
    {hint && <p id={`${id}-hint`} className="mt-1 text-xs text-gray-500">{hint}</p>}
  </div>
);

export const AuthButton = ({ children, className = '', ...props }) => (
  <button type="submit" {...props} className={`w-full btn-unified text-center justify-center hover:shadow-xl disabled:opacity-50 disabled:cursor-not-allowed ${className}`}>
    {children}
  </button>
);

export const AuthFooter = ({ children }) => <p className="mt-8 text-center text-sm text-gray-600">{children}</p>;

export default AuthLayout;
