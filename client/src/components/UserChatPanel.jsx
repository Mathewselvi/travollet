import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/hooks';
import { chatAPI } from '../utils/api';
import { toast } from '../utils/toast';

const POLL_MS = 10000;

const formatTime = (value) => new Date(value).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

// The customer's conversation with the team ("Support Inbox"). Checks for replies every
// 10 seconds while the tab is visible, and marks the team's replies as read.
const UserChatPanel = ({ onRead }) => {
  const { user } = useAuth();
  const conversationId = user?.id;
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const listRef = useRef(null);
  const lastIdRef = useRef(null);

  const load = useCallback(async () => {
    try {
      const { data } = await chatAPI.getMyHistory();
      setMessages(data);
      const last = data[data.length - 1];
      if (last && last._id !== lastIdRef.current) {
        lastIdRef.current = last._id;
        // Scroll the message list only (not the page) to the newest message.
        requestAnimationFrame(() => {
          if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
        });
        if (data.some((m) => m.isAdmin && !m.isRead)) {
          await chatAPI.markRead(conversationId);
          onRead?.();
        }
      }
    } catch {
      // try again on the next poll
    }
  }, [conversationId, onRead]);

  useEffect(() => {
    if (!conversationId) return undefined;
    let timer = null;
    const tick = async () => {
      if (document.visibilityState === 'visible') await load();
      timer = setTimeout(tick, POLL_MS);
    };
    tick();
    return () => clearTimeout(timer);
  }, [conversationId, load]);

  const send = async (event) => {
    event.preventDefault();
    const content = text.trim();
    if (!content) return;
    setSending(true);
    try {
      await chatAPI.sendMessage(conversationId, content);
      setText('');
      await load();
    } catch (error) {
      toast.error(error);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="bg-white rounded-3xl shadow-sm border border-gray-200 overflow-hidden h-[600px] flex flex-col">
      <div className="bg-black text-white p-6 flex justify-between items-center gap-4">
        <div>
          <h2 className="font-serif font-bold text-xl mb-1">Support Inbox</h2>
          <p className="text-sm text-gray-400">Direct line to Travollet Concierge</p>
        </div>
        <div className="bg-white/10 px-4 py-2 rounded-full text-xs font-bold text-gold uppercase tracking-widest">Active</div>
      </div>

      <div ref={listRef} className="flex-1 overflow-y-auto p-6 md:p-8 space-y-6 bg-gray-50" data-lenis-prevent aria-live="polite">
        {messages.length === 0 && (
          <div className="text-center text-gray-400 mt-20">
            <div className="text-5xl mb-4" aria-hidden="true">💬</div>
            <p className="text-lg">Start a conversation with us!</p>
            <p className="text-sm">We are here to help you plan your perfect trip.</p>
          </div>
        )}
        {messages.map((m) => (
          <div key={m._id} className={`flex ${m.isAdmin ? 'justify-start' : 'justify-end'}`}>
            <div className={`max-w-[85%] md:max-w-[70%] rounded-2xl p-5 ${m.isAdmin
              ? 'bg-white text-gray-800 rounded-tl-none shadow-sm border border-gray-100'
              : 'bg-black text-white rounded-tr-none shadow-md'}`}
            >
              <p className="text-sm leading-relaxed whitespace-pre-wrap break-words">{m.content}</p>
              <p className={`text-[10px] mt-2 text-right ${m.isAdmin ? 'text-gray-400' : 'text-gray-500'}`}>{formatTime(m.createdAt)}</p>
            </div>
          </div>
        ))}
      </div>

      <form onSubmit={send} className="p-4 md:p-6 bg-white border-t border-gray-100 flex gap-3 md:gap-4">
        <label htmlFor="chat-message" className="sr-only">Your message</label>
        <input
          id="chat-message"
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={2000}
          autoComplete="off"
          placeholder="Type your message..."
          className="flex-1 min-w-0 bg-gray-50 border border-gray-200 rounded-full px-6 py-4 focus:outline-none focus:ring-2 focus:ring-black focus:border-transparent transition-all"
        />
        <button
          type="submit"
          disabled={sending || !text.trim()}
          className="bg-gold text-black px-6 md:px-8 py-4 rounded-full font-bold hover:bg-yellow-500 transition-colors disabled:opacity-50 hover:shadow-lg transform active:scale-95 duration-200"
        >
          {sending ? '...' : 'Send'}
        </button>
      </form>
    </div>
  );
};

export default UserChatPanel;
