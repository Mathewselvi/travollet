import { useCallback, useEffect, useRef, useState } from 'react';
import { adminAPI } from '../../utils/api';
import { confirmDialog } from '../../utils/confirm';
import { toast } from '../../utils/toast';
import { formatPhone, whatsappLink } from '../../utils/contact';

const LIST_POLL_MS = 15000;
const THREAD_POLL_MS = 6000;
const formatTime = (value) => new Date(value).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

// Repeats `fn` every `ms` while the tab is visible.
const usePolling = (fn, ms, enabled = true) => {
  useEffect(() => {
    if (!enabled) return undefined;
    let timer = null;
    let stopped = false;
    const tick = async () => {
      if (document.visibilityState === 'visible') await fn();
      if (!stopped) timer = setTimeout(tick, ms);
    };
    tick();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [fn, ms, enabled]);
};

// The team's inbox: customers write from their dashboard (or the chat bubble when logged in).
const AdminChatPanel = ({ onChange }) => {
  const [conversations, setConversations] = useState([]);
  const [selected, setSelected] = useState(null);
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const listRef = useRef(null);
  const lastIdRef = useRef(null);
  const selectedId = selected?._id;

  const loadConversations = useCallback(async () => {
    try {
      const { data } = await adminAPI.getAllConversations();
      setConversations(data);
    } catch {
      // next poll will retry
    }
  }, []);

  const loadThread = useCallback(async () => {
    if (!selectedId) return;
    try {
      const { data } = await adminAPI.getConversationMessages(selectedId);
      setMessages(data);
      const last = data[data.length - 1];
      if (last && last._id !== lastIdRef.current) {
        lastIdRef.current = last._id;
        // Scroll the message list only (not the page) to the newest message.
        requestAnimationFrame(() => {
          if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
        });
      }
      if (data.some((m) => !m.isAdmin && !m.isRead)) {
        await adminAPI.markConversationRead(selectedId);
        onChange?.();
        loadConversations();
      }
    } catch {
      // next poll will retry
    }
  }, [selectedId, onChange, loadConversations]);

  usePolling(loadConversations, LIST_POLL_MS);
  usePolling(loadThread, THREAD_POLL_MS, Boolean(selectedId));

  const select = (user) => {
    lastIdRef.current = null;
    setMessages([]);
    setSelected(user);
  };

  const send = async (event) => {
    event.preventDefault();
    const content = text.trim();
    if (!content || !selectedId) return;
    setSending(true);
    try {
      await adminAPI.sendAdminMessage(selectedId, content);
      setText('');
      await loadThread();
      loadConversations();
    } catch (error) {
      toast.error(error);
    } finally {
      setSending(false);
    }
  };

  const remove = async (user) => {
    if (!(await confirmDialog({ title: `Delete the conversation with ${user.name}?`, message: 'All messages in it will be removed. This cannot be undone.', confirmText: 'Delete', danger: true }))) return;
    try {
      await adminAPI.deleteConversation(user._id);
      if (selectedId === user._id) {
        setSelected(null);
        setMessages([]);
      }
      loadConversations();
      onChange?.();
      toast.success('Conversation deleted');
    } catch (error) {
      toast.error(error);
    }
  };

  const wa = selected ? whatsappLink(selected.phone, `Hi ${selected.name}!`) : null;

  return (
    <div className="max-w-7xl mx-auto">
      <div className="bg-white rounded-3xl shadow-sm border border-gray-200 overflow-hidden h-[600px] flex">
        <div className={`w-full md:w-1/3 border-r border-gray-200 bg-gray-50 flex-col ${selected ? 'hidden md:flex' : 'flex'}`}>
          <div className="p-4 border-b border-gray-200 bg-white">
            <h1 className="font-serif font-bold text-lg">Inbox</h1>
            <p className="text-xs text-gray-500">Recent customer inquiries</p>
          </div>
          <div className="flex-1 overflow-y-auto" data-lenis-prevent>
            {conversations.length === 0 ? (
              <div className="p-6 text-center text-gray-400 text-sm">No messages yet.</div>
            ) : (
              <ul>
                {conversations.map((conv) => {
                  const active = selectedId === conv.user._id;
                  return (
                    <li key={conv.user._id} className={`relative border-b border-gray-100 transition-colors hover:bg-white ${active ? 'bg-white border-l-4 border-l-black' : ''}`}>
                      <button type="button" onClick={() => select(conv.user)} className="w-full text-left p-4 pr-12" aria-current={active ? 'true' : undefined}>
                        <span className="flex items-start gap-2 mb-1">
                          <span className={`font-bold text-sm ${active ? 'text-black' : 'text-gray-700'}`}>{conv.user.name}</span>
                          {conv.unreadCount > 0 && (
                            <span className="bg-gold text-black text-[10px] font-bold px-2 py-0.5 rounded-full">{conv.unreadCount}<span className="sr-only"> unread</span></span>
                          )}
                        </span>
                        <span className="block text-xs text-gray-500 truncate">{conv.lastMessage}</span>
                        <span className="block text-[10px] text-gray-400 mt-1">{formatTime(conv.lastMessageDate)}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => remove(conv.user)}
                        title="Delete Conversation"
                        aria-label={`Delete conversation with ${conv.user.name}`}
                        className="absolute top-3 right-3 text-gray-400 hover:text-red-500 transition-colors p-1"
                      >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>

        <div className={`flex-1 flex-col bg-white min-w-0 ${selected ? 'flex' : 'hidden md:flex'}`}>
          {selected ? (
            <>
              <div className="p-4 border-b border-gray-100 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <button type="button" className="md:hidden text-gray-500 hover:text-black text-lg" onClick={() => setSelected(null)} aria-label="Back to inbox">←</button>
                  <div className="min-w-0">
                    <h2 className="font-bold truncate">{selected.name}</h2>
                    <p className="text-xs text-gray-500 truncate">{selected.email}{selected.phone ? ` · ${formatPhone(selected.phone)}` : ''}</p>
                  </div>
                </div>
                {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className="shrink-0 text-xs font-bold uppercase tracking-wider text-green-700 hover:underline">WhatsApp</a>}
              </div>

              <div ref={listRef} className="flex-1 overflow-y-auto p-6 space-y-4" data-lenis-prevent aria-live="polite">
                {messages.map((m) => (
                  <div key={m._id} className={`flex ${m.isAdmin ? 'justify-end' : 'justify-start'}`}>
                    <div className={`max-w-[85%] md:max-w-[70%] rounded-2xl px-5 py-3 text-sm ${m.isAdmin ? 'bg-black text-white rounded-tr-none' : 'bg-gray-100 text-gray-800 rounded-tl-none'}`}>
                      <p className="whitespace-pre-wrap break-words">{m.content}</p>
                      <p className={`text-[10px] mt-1 text-right ${m.isAdmin ? 'text-gray-400' : 'text-gray-500'}`}>{formatTime(m.createdAt)}</p>
                    </div>
                  </div>
                ))}
              </div>

              <form onSubmit={send} className="p-4 border-t border-gray-100 flex gap-3">
                <label htmlFor="admin-reply" className="sr-only">Reply</label>
                <input
                  id="admin-reply"
                  type="text"
                  value={text}
                  maxLength={2000}
                  autoComplete="off"
                  onChange={(e) => setText(e.target.value)}
                  placeholder="Type your reply..."
                  className="flex-1 min-w-0 bg-gray-50 border border-gray-200 rounded-full px-5 py-3 focus:outline-none focus:border-black transition-colors"
                />
                <button type="submit" disabled={sending || !text.trim()} className="bg-gold text-black px-6 py-2 rounded-full font-bold hover:bg-yellow-500 transition-colors disabled:opacity-50">
                  {sending ? '...' : 'Send'}
                </button>
              </form>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-gray-400 p-6 text-center">
              <svg className="w-16 h-16 mb-4 opacity-20" fill="currentColor" viewBox="0 0 20 20" aria-hidden="true"><path d="M2.003 5.884L10 9.882l7.997-3.998A2 2 0 0016 4H4a2 2 0 00-1.997 1.884z" /><path d="M18 8.118l-8 4-8-4V14a2 2 0 002 2h12a2 2 0 002-2V8.118z" /></svg>
              <p>Select a conversation to view details</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default AdminChatPanel;
