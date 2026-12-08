import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth, useSettings } from '../context/hooks';
import { chatAPI } from '../utils/api';
import { telLink, whatsappLink } from '../utils/contact';
import { toast } from '../utils/toast';

const OPEN_POLL_MS = 8000; // while the chat is open
const CLOSED_POLL_MS = 60000; // checking for new replies while it is closed

// Runs `task` now and then every `ms` while the browser tab is visible.
const usePolling = (task, ms, enabled) => {
  useEffect(() => {
    if (!enabled) return undefined;
    let timer = null;
    let stopped = false;
    const tick = async () => {
      if (document.visibilityState === 'visible') await task();
      if (!stopped) timer = setTimeout(tick, ms);
    };
    tick();
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        clearTimeout(timer);
        tick();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [task, ms, enabled]);
};

// Round "chat with us" button, bottom right. Customers chat with the team (the admin replies
// from Admin → Messages). Visitors who are not logged in get WhatsApp, call and log-in options.
const ChatWidget = () => {
  const { user, isAuthenticated } = useAuth();
  const { settings } = useSettings();
  const { pathname, search } = useLocation();
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [newMessage, setNewMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const messagesEndRef = useRef(null);
  const lastIdRef = useRef(null);

  const isCustomer = isAuthenticated && user?.role !== 'admin';
  const conversationId = user?.id;
  const hidden = pathname.startsWith('/admin') || user?.role === 'admin';

  const loadMessages = useCallback(async () => {
    try {
      const { data } = await chatAPI.getMyHistory();
      setMessages(data);
      const last = data[data.length - 1];
      if (last && last._id !== lastIdRef.current) {
        lastIdRef.current = last._id;
        setTimeout(() => messagesEndRef.current?.scrollIntoView({ block: 'nearest' }), 50);
      }
      if (data.some((m) => m.isAdmin && !m.isRead)) await chatAPI.markRead(conversationId);
      setUnreadCount(0);
    } catch {
      // try again on the next check
    }
  }, [conversationId]);

  const loadUnread = useCallback(async () => {
    try {
      const { data } = await chatAPI.getUnreadCount();
      setUnreadCount(data.count || 0);
    } catch {
      // try again on the next check
    }
  }, []);

  usePolling(loadMessages, OPEN_POLL_MS, isCustomer && isOpen && !hidden);
  usePolling(loadUnread, CLOSED_POLL_MS, isCustomer && !isOpen && !hidden);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = (event) => {
      if (event.key === 'Escape') setIsOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen]);

  if (hidden) return null;

  const handleSendMessage = async (e) => {
    e.preventDefault();
    const content = newMessage.trim();
    if (!content || sending) return;
    setSending(true);
    try {
      await chatAPI.sendMessage(conversationId, content);
      setNewMessage('');
      await loadMessages();
    } catch (err) {
      toast.error(err);
    } finally {
      setSending(false);
    }
  };

  const waHref = whatsappLink(settings.whatsappNumber, 'Hi! I am planning a trip to Munnar and would like some help.');
  const phoneHref = telLink(settings.phone);
  // On the trip planner, phones have a price bar at the bottom: sit above it.
  const raised = pathname === '/customize';

  return (
    <div
      className={`no-print chat-launcher fixed right-6 z-[9999] flex flex-col items-end ${raised ? 'bottom-24 lg:bottom-6' : 'bottom-6'}`}
      style={{ marginBottom: 'env(safe-area-inset-bottom, 0px)' }}
    >
      {isOpen && (
        <div
          role="dialog"
          aria-label="Chat with Travollet support"
          className="mb-4 w-80 md:w-96 max-w-[calc(100vw-3rem)] bg-white rounded-2xl shadow-2xl border border-gray-100 overflow-hidden flex flex-col h-[500px] max-h-[calc(100svh-8rem)] animate-fade-in-up"
        >
          <div className="bg-black text-white p-4 flex justify-between items-center">
            <div className="flex items-center gap-3">
              <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse"></div>
              <div>
                <h2 className="font-bold text-sm">Travollet Support</h2>
                <p className="text-[10px] text-gray-400">Usually replies in minutes</p>
              </div>
            </div>
            <button type="button" onClick={() => setIsOpen(false)} className="text-gray-400 hover:text-white" aria-label="Close chat">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" /></svg>
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-gray-50" data-lenis-prevent aria-live="polite">
            {(!isCustomer || messages.length === 0) && (
              <div className="text-center text-xs text-gray-400 mt-10">
                <p>Start a conversation with us!</p>
                <p>We are here to help you plan your perfect trip.</p>
              </div>
            )}
            {!isCustomer && (
              <div className="flex flex-col gap-3 mt-8 px-4">
                {waHref && (
                  <a href={waHref} target="_blank" rel="noopener noreferrer" className="bg-black text-white text-center text-xs font-bold uppercase tracking-widest rounded-full px-4 py-3 hover:bg-gold transition-colors">
                    Chat on WhatsApp
                  </a>
                )}
                {phoneHref && (
                  <a href={phoneHref} className="border border-black text-black text-center text-xs font-bold uppercase tracking-widest rounded-full px-4 py-3 hover:bg-black hover:text-white transition-colors">
                    Call us
                  </a>
                )}
                <Link to="/login" state={{ from: { pathname, search } }} onClick={() => setIsOpen(false)} className="border border-black text-black text-center text-xs font-bold uppercase tracking-widest rounded-full px-4 py-3 hover:bg-black hover:text-white transition-colors">
                  Login to chat here
                </Link>
                <Link to="/contact" onClick={() => setIsOpen(false)} className="text-center text-xs text-gray-500 underline hover:text-black">
                  Or send us a message
                </Link>
              </div>
            )}
            {isCustomer && messages.map((msg) => (
              <div key={msg._id} className={`flex ${msg.isAdmin ? 'justify-start' : 'justify-end'}`}>
                <div
                  className={`max-w-[80%] rounded-xl px-4 py-2 text-sm whitespace-pre-wrap break-words ${msg.isAdmin
                    ? 'bg-gray-200 text-gray-800 rounded-tl-none'
                    : 'bg-black text-white rounded-tr-none'}`}
                >
                  {msg.content}
                </div>
              </div>
            ))}
            <div ref={messagesEndRef} />
          </div>

          {isCustomer && (
            <form onSubmit={handleSendMessage} className="p-3 bg-white border-t border-gray-100 flex gap-2">
              <label htmlFor="chat-widget-message" className="sr-only">Your message</label>
              <input
                id="chat-widget-message"
                type="text"
                value={newMessage}
                maxLength={2000}
                onChange={(e) => setNewMessage(e.target.value)}
                placeholder="Type your message..."
                className="flex-1 bg-gray-50 border border-gray-200 rounded-full px-4 py-2 text-sm focus:outline-none focus:border-black transition-colors"
              />
              <button
                type="submit"
                disabled={!newMessage.trim() || sending}
                aria-label="Send message"
                className="bg-black text-white p-2 rounded-full hover:bg-gold disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 19l9-2-9-18-9 18 9-2zm0 0v-8" /></svg>
              </button>
            </form>
          )}
        </div>
      )}

      {!isOpen && (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          aria-label={unreadCount > 0 ? `Chat with us (${unreadCount} new)` : 'Chat with us'}
          className="chat-widget-toggle w-14 h-14 bg-black text-white rounded-full shadow-lg hover:bg-gold hover:scale-110 transition-all duration-300 flex items-center justify-center relative group"
        >
          {unreadCount > 0 && (
            <span className="absolute -top-1 -right-1 bg-red-600 text-white text-xs font-bold w-5 h-5 flex items-center justify-center rounded-full shadow-sm animate-bounce">
              {unreadCount}
            </span>
          )}
          <span className="absolute right-full mr-3 bg-white text-black text-xs font-bold px-3 py-1 rounded-lg shadow-md opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap pointer-events-none">Chat with us</span>
          <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" /></svg>
        </button>
      )}
    </div>
  );
};

export default ChatWidget;
