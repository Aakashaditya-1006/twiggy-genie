import { createElement, Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ArrowUp, Check, ChefHat, CircleHelp, Clock3, CreditCard, LoaderCircle,
  LogOut, MapPin, MessageSquare, Minus, Plus, ShieldCheck, ShoppingBag,
  Sparkles, Utensils, X
} from 'lucide-react';

const API = (import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:4000').replace(/\/$/, '');
type Profile = {
  city: string; diet: string; allergens: string[]; budget: number;
  address?: string | null; lat?: number | null; lng?: number | null;
};
type Cart = { id: string; items: Array<any>; itemCount: number; total: number };
type ChatMessage = { role: 'user' | 'assistant'; content: string };
type ToolHistory = { name: string; result: any; userMessageCountAtCall: number };
type ToolEvent = { id: string; callId?: string; name: string; arguments?: any; result?: any; status: 'running' | 'success' | 'error' };

async function api(path: string, token: string, init: RequestInit = {}) {
  const response = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      Authorization: `Bearer ${token}`,
      ...init.headers
    }
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error ?? `Request failed: ${response.status}`);
  return body;
}

function parseSseBlock(block: string) {
  const lines = block.split(/\r?\n/);
  const event = lines.find(line => line.startsWith('event:'))?.slice(6).trim() ?? 'message';
  const data = lines.filter(line => line.startsWith('data:')).map(line => line.slice(5).trim()).join('\n');
  if (!data) return null;
  try { return { event, data: JSON.parse(data) }; } catch { return null; }
}


function renderInline(value: string, keyPrefix: string): ReactNode[] {
  value = value.replaceAll(String.fromCharCode(92) + '*', '*').replaceAll(String.fromCharCode(92) + '_', '_');
  const pattern = /(\*\*[^*]+\*\*|__[^_]+__|\*[^*]+\*|_[^_]+_)/g;
  return value.split(pattern).filter(Boolean).map((part, index) => {
    const key = keyPrefix + '-' + index;
    if ((part.startsWith('**') && part.endsWith('**')) || (part.startsWith('__') && part.endsWith('__'))) return createElement('strong', { key }, part.slice(2, -2));
    if ((part.startsWith('*') && part.endsWith('*')) || (part.startsWith('_') && part.endsWith('_'))) return createElement('em', { key }, part.slice(1, -1));
    return part;
  });
}

function renderMarkdown(markdown: string): ReactNode {
  const normalized = markdown.replace(/\\n/g, '\n').replace(/\\r/g, '').replace(/\r/g, '');
  const lines = normalized.split('\n');
  const fence = String.fromCharCode(96).repeat(3);
  const blocks: ReactNode[] = [];
  let index = 0;
  while (index < lines.length) {
    const line = lines[index];
    if (!line.trim()) { index += 1; continue; }
    if (line.trim().startsWith(fence)) {
      const language = line.trim().slice(3).trim();
      index += 1;
      const code: string[] = [];
      while (index < lines.length && !lines[index].trim().startsWith(fence)) code.push(lines[index++]);
      if (index < lines.length) index += 1;
      blocks.push(createElement('pre', { className: 'markdown-code', key: 'code-' + blocks.length }, createElement('code', { 'data-language': language }, code.join('\n'))));
      continue;
    }
    if (/^\s*\|?.+\|.+\|?\s*$/.test(line) && index + 1 < lines.length && /^\s*\|?\s*:?-{3,}(?:\s*\|.*)?\s*$/.test(lines[index + 1])) {
      const cells = (row: string) => row.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(cell => cell.trim());
      const headers = cells(line);
      index += 2;
      const rows: string[][] = [];
      while (index < lines.length && lines[index].includes('|') && lines[index].trim()) rows.push(cells(lines[index++]));
      blocks.push(createElement('div', { className: 'markdown-table-wrap', key: 'table-' + blocks.length },
        createElement('table', { className: 'markdown-table' },
          createElement('thead', null, createElement('tr', null, ...headers.map((cell, i) => createElement('th', { key: i }, ...renderInline(cell, 'th-' + i))))),
          createElement('tbody', null, ...rows.map((row, ri) => createElement('tr', { key: ri },
            ...headers.map((_, ci) => createElement('td', { key: ci }, ...renderInline(row[ci] ?? '', 'td-' + ri + '-' + ci)))))))));
      continue;
    }
    const heading = line.match(/^(#{1,3})\s+(.+)$/);
    if (heading) {
      blocks.push(createElement('h' + heading[1].length, { className: 'markdown-heading', key: 'heading-' + blocks.length }, ...renderInline(heading[2], 'h-' + blocks.length)));
      index += 1;
      continue;
    }
    if (/^\s*[-*+]\s+/.test(line) || /^\s*\d+[.)]\s+/.test(line)) {
      const ordered = /^\s*\d+[.)]\s+/.test(line);
      const items: ReactNode[] = [];
      while (index < lines.length && (/^\s*[-*+]\s+/.test(lines[index]) || /^\s*\d+[.)]\s+/.test(lines[index]))) {
        const content = lines[index++].replace(/^\s*(?:[-*+]\s+|\d+[.)]\s+)/, '');
        items.push(createElement('li', { key: items.length }, ...renderInline(content, 'li-' + items.length)));
      }
      blocks.push(createElement(ordered ? 'ol' : 'ul', { className: 'markdown-list', key: 'list-' + blocks.length }, ...items));
      continue;
    }
    const paragraph = [line.trim()];
    index += 1;
    while (index < lines.length && lines[index].trim() && !/^#{1,3}\s+/.test(lines[index]) &&
      !lines[index].trim().startsWith(fence) && !/^\s*[-*+]\s+/.test(lines[index]) &&
      !/^\s*\d+[.)]\s+/.test(lines[index])) paragraph.push(lines[index++].trim());
    blocks.push(createElement('p', { key: 'paragraph-' + blocks.length }, ...renderInline(paragraph.join(' '), 'p-' + blocks.length)));
  }
  return createElement(Fragment, null, ...blocks);
}

export default function App() {
  const [token, setToken] = useState(() => sessionStorage.getItem('twiggy_token') ?? '');
  const [profile, setProfile] = useState<Profile | null>(null);
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [authForm, setAuthForm] = useState({ email: '', password: '', name: '', city: 'Bengaluru' });
  const [authError, setAuthError] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [toolHistory, setToolHistory] = useState<ToolHistory[]>([]);
  const [toolEvents, setToolEvents] = useState<ToolEvent[]>([]);
  const [cart, setCart] = useState<Cart | null>(null);
  const [orders, setOrders] = useState<any[]>([]);
  const [busy, setBusy] = useState(false);
  const [chatError, setChatError] = useState('');
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileDraft, setProfileDraft] = useState<Profile | null>(null);
  const [locationStatus, setLocationStatus] = useState('');
  const [locating, setLocating] = useState(false);
  const [activeTab, setActiveTab] = useState<'cart' | 'orders'>('cart');
  const [mobilePanel, setMobilePanel] = useState(false);
  const [showTools, setShowTools] = useState(true);
  const messagesEnd = useRef<HTMLDivElement>(null);
  const toolHistoryRef = useRef<ToolHistory[]>([]);
  const messagesRef = useRef<ChatMessage[]>([]);

  useEffect(() => { toolHistoryRef.current = toolHistory; }, [toolHistory]);
  useEffect(() => { messagesRef.current = messages; }, [messages]);
  useEffect(() => { messagesEnd.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages, toolEvents]);

  const refreshData = useCallback(async (auth: string) => {
    const [p, c, o] = await Promise.all([
      api('/api/profile', auth),
      api('/api/cart', auth),
      api('/api/orders', auth)
    ]);
    setProfile(p.profile);
    setProfileDraft(p.profile);
    setCart(c.cart);
    setOrders(o.orders);
  }, []);

  useEffect(() => {
    if (!token) return;
    refreshData(token).catch(error => {
      setAuthError(error.message);
      sessionStorage.removeItem('twiggy_token');
      setToken('');
    });
  }, [token, refreshData]);

  const latestPreview = useMemo(() => {
    return [...toolHistory].reverse().find(item => item.name === 'preview_order' && item.result?.confirmationId)?.result ?? null;
  }, [toolHistory]);

  const approvalCount = useMemo(() => {
    if (!latestPreview) return 0;
    const entry = [...toolHistory].reverse().find(item => item.name === 'preview_order' && item.result?.confirmationId);
    const after = messages.filter(message => message.role === 'user').slice(entry?.userMessageCountAtCall ?? 0);
    return after.filter(message => /^(yes|y|yeah|yep|sure|confirm|confirmed|go ahead|proceed|place the order|do it|approved)[.! ]*$/i.test(message.content.trim())).length;
  }, [latestPreview, messages, toolHistory]);

  async function authenticate() {
    setAuthError('');
    try {
      const path = authMode === 'login' ? '/api/auth/login' : '/api/auth/signup';
      const payload = authMode === 'login'
        ? { email: authForm.email, password: authForm.password }
        : authForm;
      const response = await fetch(`${API}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? 'Authentication failed');
      sessionStorage.setItem('twiggy_token', body.token);
      setToken(body.token);
      const greeting = [{ role: 'assistant' as const, content: `Hello${body.user?.name ? ` ${body.user.name}` : ''}. Tell me what you would like to eat, and I will check restaurants and menus against your profile.` }];
      messagesRef.current = greeting;
      setMessages(greeting);
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : 'Authentication failed');
    }
  }

  function logout() {
    sessionStorage.removeItem('twiggy_token');
    setToken('');
    setProfile(null);
    setMessages([]);
    messagesRef.current = [];
    setToolHistory([]);
    toolHistoryRef.current = [];
    setToolEvents([]);
    setCart(null);
    setOrders([]);
  }

  function useCurrentLocation() {
    if (!navigator.geolocation) {
      setLocationStatus('Location access is not supported by this browser.');
      return;
    }
    setLocating(true);
    setLocationStatus('Requesting your location…');
    navigator.geolocation.getCurrentPosition(
      position => {
        setProfileDraft(current => current ? { ...current, lat: Number(position.coords.latitude.toFixed(6)), lng: Number(position.coords.longitude.toFixed(6)) } : current);
        setLocationStatus('Coordinates captured. Save preferences to enable distance-based search.');
        setLocating(false);
      },
      error => {
        const message = error.code === error.PERMISSION_DENIED
          ? 'Location permission was denied. Allow location access in your browser, or enter coordinates manually.'
          : error.code === error.POSITION_UNAVAILABLE
            ? 'Your location is currently unavailable. Try again or enter coordinates manually.'
            : 'Location request timed out. Try again or enter coordinates manually.';
        setLocationStatus(message);
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 }
    );
  }

  async function saveProfile() {
    if (!profileDraft || !token) return;
    try {
      const body = {
        city: profileDraft.city,
        diet: profileDraft.diet,
        allergens: profileDraft.allergens,
        budget: Number(profileDraft.budget),
        ...(profileDraft.address ? { address: profileDraft.address } : {}),
        ...(profileDraft.lat != null && profileDraft.lng != null ? { lat: Number(profileDraft.lat), lng: Number(profileDraft.lng) } : {})
      };
      const response = await api('/api/profile', token, { method: 'PATCH', body: JSON.stringify(body) });
      setProfile(response.profile);
      setProfileDraft(response.profile);
      setProfileOpen(false);
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : 'Could not save profile');
    }
  }

  async function sendMessage(text = draft) {
    const value = text.trim();
    if (!value || !token || busy) return;
    setDraft('');
    setChatError('');
    const nextMessages = [...messagesRef.current, { role: 'user' as const, content: value }, { role: 'assistant' as const, content: '' }];
    messagesRef.current = nextMessages;
    setMessages(nextMessages);
    setBusy(true);
    const eventIds = new Map<string, string>();

    try {
      const response = await fetch(`${API}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ messages: nextMessages.slice(0, -1), toolHistory: toolHistoryRef.current })
      });
      if (!response.ok || !response.body) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.error ?? `Agent request failed: ${response.status}`);
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let assistantText = '';

      const handleEvent = async (event: string, data: any) => {
        if (event === 'token') {
          assistantText += data.text ?? '';
          setMessages(current => {
            const updated = [...current];
            updated[updated.length - 1] = { role: 'assistant', content: assistantText };
            messagesRef.current = updated;
            return updated;
          });
        } else if (event === 'tool_start') {
          const callId = String(data.callId ?? crypto.randomUUID());
          const id = callId;
          eventIds.set(callId, id);
          setToolEvents(current => [...current, { id, callId, name: data.name, arguments: data.arguments, status: 'running' }]);
        } else if (event === 'tool_result') {
          const callId = data.callId ? String(data.callId) : '';
          const id = callId ? eventIds.get(callId) : undefined;
          const status = data.isError ? 'error' : 'success';
          setToolEvents(current => {
            if (id) return current.map(item => item.id === id ? { ...item, result: data.result, status } : item);
            const pendingIndex = current.map((item, i) => ({ item, i })).reverse().find(({ item }) => item.name === data.name && item.status === 'running')?.i;
            return pendingIndex === undefined ? [...current, { id: crypto.randomUUID(), name: data.name, result: data.result, status }] :
              current.map((item, i) => i === pendingIndex ? { ...item, result: data.result, status } : item);
          });
          if (!data.isError && ['add_to_cart', 'update_cart_item', 'remove_cart_item', 'clear_cart', 'place_order'].includes(data.name)) {
            setToolHistory([]);
            toolHistoryRef.current = [];
          }
          if (data.name === 'preview_order' && !data.isError && data.result?.confirmationId) {
            const historyEntry = {
              name: 'preview_order',
              result: data.result,
              userMessageCountAtCall: Number(data.userMessageCountAtCall ?? messagesRef.current.filter(m => m.role === 'user').length)
            };
            setToolHistory(current => {
              const next = [...current, historyEntry];
              toolHistoryRef.current = next;
              return next;
            });
          }
          if (['add_to_cart', 'update_cart_item', 'remove_cart_item', 'clear_cart', 'view_cart', 'place_order', 'cancel_order', 'list_orders'].includes(data.name)) {
            try {
              const [c, o] = await Promise.all([api('/api/cart', token), api('/api/orders', token)]);
              setCart(c.cart);
              setOrders(o.orders);
            } catch { /* The tool result remains visible; the next refresh can recover. */ }
          }
        } else if (event === 'error') {
          setChatError(data.message ?? 'Agent failed');
        } else if (event === 'limit') {
          setChatError(data.message ?? 'Agent limit reached');
        }
      };

      while (true) {
        const { value: chunk, done } = await reader.read();
        buffer += decoder.decode(chunk ?? new Uint8Array(), { stream: !done });
        const blocks = buffer.split(/\r?\n\r?\n/);
        buffer = blocks.pop() ?? '';
        for (const block of blocks) {
          const parsed = parseSseBlock(block);
          if (parsed) await handleEvent(parsed.event, parsed.data);
        }
        if (done) break;
      }
      if (buffer.trim()) {
        const parsed = parseSseBlock(buffer);
        if (parsed) await handleEvent(parsed.event, parsed.data);
      }
    } catch (error) {
      setChatError(error instanceof Error ? error.message : 'Agent request failed');
    } finally {
      setBusy(false);
      if (token) {
        try {
          const c = await api('/api/cart', token);
          setCart(c.cart);
        } catch { /* no-op */ }
      }
    }
  }

  if (!token) {
    return (
      <div className="auth-shell">
        <div className="auth-panel">
          <div className="brand-mark"><span className="brand-icon"><ChefHat size={21} /></span><span>Twiggy<span className="brand-light">Genie</span></span></div>
          <div className="auth-copy">
            <div className="eyebrow"><Sparkles size={13} /> FOOD, WITH INTELLIGENCE</div>
            <h1>Good food.<br /><em>Less guesswork.</em></h1>
            <p>Your food assistant checks menus against your diet, allergens and budget before anything reaches your cart.</p>
          </div>
          <div className="auth-card">
            <div className="auth-tabs">
              <button className={authMode === 'login' ? 'active' : ''} onClick={() => setAuthMode('login')}>Sign in</button>
              <button className={authMode === 'signup' ? 'active' : ''} onClick={() => setAuthMode('signup')}>Create account</button>
            </div>
            {authMode === 'signup' && <label>Full name<input value={authForm.name} onChange={e => setAuthForm({ ...authForm, name: e.target.value })} placeholder="Your name" /></label>}
            <label>Email address<input type="email" value={authForm.email} onChange={e => setAuthForm({ ...authForm, email: e.target.value })} placeholder="you@example.com" /></label>
            <label>Password<input type="password" value={authForm.password} onChange={e => setAuthForm({ ...authForm, password: e.target.value })} placeholder="At least 10 characters" /></label>
            {authMode === 'signup' && <label>City<select value={authForm.city} onChange={e => setAuthForm({ ...authForm, city: e.target.value })}>{['Bengaluru','Mumbai','Delhi','Hyderabad','Chennai','Pune'].map(city => <option key={city}>{city}</option>)}</select></label>}
            {authError && <div className="inline-error">{authError}</div>}
            <button className="primary-button full" onClick={authenticate}>{authMode === 'login' ? 'Sign in' : 'Create account'} <ArrowUp size={16} /></button>
          </div>
          <div className="auth-foot"><ShieldCheck size={14} /> Your profile and orders are scoped to your account.</div>
        </div>
        <div className="auth-visual">
          <div className="visual-orbit orbit-one" /><div className="visual-orbit orbit-two" />
          <div className="visual-center"><Utensils size={44} strokeWidth={1.2} /><span>Eat well.<br />Choose clearly.</span></div>
          <div className="floating-note note-a"><span className="note-dot green" /> Diet-aware recommendations</div>
          <div className="floating-note note-b"><span className="note-dot amber" /> Explicit order confirmation</div>
          <div className="visual-caption">A better way to decide<br />what goes on your plate.</div>
        </div>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand-mark"><span className="brand-icon"><ChefHat size={19} /></span><span>Twiggy<span className="brand-light">Genie</span></span></div>
        <div className="topbar-center"><span className="status-dot" /> COMMERCE AGENT <span className="topbar-divider">/</span> <span className="muted">{profile?.city ?? 'Loading profile'}</span></div>
        <div className="topbar-actions">
          <button className="profile-chip" onClick={() => setProfileOpen(true)}><span className="avatar">{profile?.diet?.slice(0,1).toUpperCase() ?? 'U'}</span><span>{profile?.diet ?? 'Profile'}</span></button>
          <button className="icon-button" title="Sign out" onClick={logout}><LogOut size={17} /></button>
        </div>
      </header>

      <main className="workspace">
        <section className="chat-column">
          <div className="conversation-head">
            <div><div className="eyebrow">YOUR FOOD ASSISTANT</div><h2>What are you in the mood for?</h2></div>
            <div className="conversation-meta"><span className="live-pill"><span /> LIVE</span><span className="muted">MCP connected</span></div>
          </div>
          <div className="chat-scroll">
            {messages.length === 0 && (
              <div className="welcome-card">
                <div className="welcome-icon"><Sparkles size={22} /></div>
                <h3>Let's find something good.</h3>
                <p>Ask naturally. I’ll check restaurants, menu details and your saved food constraints.</p>
                <div className="prompt-grid">
                  {['Find a good veg South Indian place nearby','Suggest a Jain-friendly dinner under ₹500','I want something spicy, but no peanuts','Show me highly rated restaurants in Bengaluru'].map(prompt => <button key={prompt} onClick={() => sendMessage(prompt)}>{prompt}<ArrowUp size={13} /></button>)}
                </div>
              </div>
            )}
            {messages.map((message, index) => (
              <div className={`message-row ${message.role}`} key={index}>
                {message.role === 'assistant' && <div className="assistant-avatar"><Sparkles size={15} /></div>}
                <div className="message-content">
                  <div className="message-label">{message.role === 'assistant' ? 'GENIE' : 'YOU'}</div>
                  <div className="message-bubble">{message.content ? renderMarkdown(message.content) : (busy && index === messages.length - 1 ? <span className="typing"><i /><i /><i /></span> : '')}</div>
                </div>
              </div>
            ))}
            {toolEvents.length > 0 && showTools && (
              <div className="tool-feed">
                <button className="tool-feed-head" onClick={() => setShowTools(false)}><span><span className="tool-pulse" /> TOOL ACTIVITY</span><span>HIDE <X size={12} /></span></button>
                {toolEvents.slice(-8).map(event => (
                  <div className="tool-line" key={event.id}>
                    <span className={`tool-status ${event.status}`}>{event.status === 'running' ? <LoaderCircle size={13} className="spin" /> : event.status === 'success' ? <Check size={13} /> : <X size={13} />}</span>
                    <span className="tool-name">{event.name}</span>
                    <span className="tool-state">{event.status === 'running' ? 'RUNNING' : event.status.toUpperCase()}</span>
                  </div>
                ))}
              </div>
            )}
            {toolEvents.length > 0 && !showTools && <button className="show-tools" onClick={() => setShowTools(true)}>Show tool activity ({toolEvents.length})</button>}
            {chatError && <div className="chat-error"><CircleHelp size={15} /> {chatError}</div>}
            <div ref={messagesEnd} />
          </div>
          {latestPreview && (
            <div className="preview-banner">
              <div className="preview-banner-head"><span><CreditCard size={15} /> ORDER PREVIEW</span><span className="preview-total">₹{latestPreview.order?.total}</span></div>
              <div className="preview-details">
                {(latestPreview.order?.items ?? []).map((item: any) => <span key={item.dishId}>{item.quantity}× {item.name}</span>)}
                <small><MapPin size={12} /> {latestPreview.order?.deliveryAddress}</small>
              </div>
              {latestPreview.requiresAdditionalHighValueApproval
                ? <button className="confirm-button" disabled={busy || approvalCount >= 2} onClick={() => sendMessage('yes')}>{approvalCount === 0 ? 'Approve preview · 1 of 2' : approvalCount === 1 ? 'Give second approval · 2 of 2' : 'Approvals submitted'} <Check size={15} /></button>
                : <button className="confirm-button" disabled={busy || approvalCount >= 1} onClick={() => sendMessage('yes')}>{approvalCount === 0 ? 'Confirm this order' : 'Confirmation submitted'} <Check size={15} /></button>}
              <div className="preview-expiry">Confirmation expires in 10 minutes. Cart changes require a new preview.</div>
            </div>
          )}
          <div className="composer-wrap">
            <form className="composer" onSubmit={e => { e.preventDefault(); void sendMessage(); }}>
              <textarea value={draft} onChange={e => setDraft(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void sendMessage(); } }} placeholder="Ask Genie what you should eat…" rows={1} disabled={busy} />
              <button type="submit" disabled={busy || !draft.trim()} className="send-button">{busy ? <LoaderCircle size={17} className="spin" /> : <ArrowUp size={18} />}</button>
            </form>
            <div className="composer-foot"><span><ShieldCheck size={12} /> Diet and allergen checks run before cart updates</span><span>ENTER TO SEND · SHIFT + ENTER FOR NEW LINE</span></div>
          </div>
        </section>

        <aside className={`side-panel ${mobilePanel ? 'mobile-open' : ''}`}>
          <div className="side-head">
            <div><div className="eyebrow">YOUR SESSION</div><h3>Order desk</h3></div>
            <button className="icon-button mobile-close" onClick={() => setMobilePanel(false)}><X size={18} /></button>
          </div>
          <div className="side-tabs">
            <button className={activeTab === 'cart' ? 'active' : ''} onClick={() => setActiveTab('cart')}><ShoppingBag size={15} /> Cart <span>{cart?.itemCount ?? 0}</span></button>
            <button className={activeTab === 'orders' ? 'active' : ''} onClick={() => setActiveTab('orders')}><Clock3 size={15} /> Orders <span>{orders.length}</span></button>
          </div>
          {activeTab === 'cart' ? (
            <div className="side-content">
              {cart?.items?.length ? (
                <>
                  <div className="cart-restaurant"><span className="restaurant-symbol"><Utensils size={16} /></span><div><strong>{cart.items[0]?.dish?.restaurant?.name ?? 'Selected restaurant'}</strong><small>{cart.items.length} menu item{cart.items.length === 1 ? '' : 's'}</small></div></div>
                  <div className="cart-items">
                    {cart.items.map(item => <div className="cart-item" key={item.id}><div className="cart-item-info"><strong>{item.dish?.name}</strong><small>₹{item.dish?.price} each</small></div><div className="quantity"><span>{item.quantity}×</span></div><strong className="line-price">₹{item.quantity * item.dish?.price}</strong></div>)}
                  </div>
                  <div className="cart-total"><span>Subtotal</span><strong>₹{cart.total}</strong></div>
                  <div className="cart-note"><ShieldCheck size={14} /> Eligibility checks passed for current cart items.</div>
                  <button className="outline-button" onClick={() => sendMessage('Please review my cart and prepare an order preview. Do not place the order yet.')}>Review order <ArrowUp size={14} /></button>
                </>
              ) : <div className="empty-state"><div><ShoppingBag size={24} /></div><strong>Your cart is empty</strong><p>Ask Genie to find a dish that matches your preferences.</p></div>}
            </div>
          ) : (
            <div className="side-content">
              {orders.length ? orders.map(order => <div className="order-card" key={order.id}><div className="order-card-top"><strong>{order.restaurant?.name}</strong><span className={`order-status ${order.status.toLowerCase()}`}>{order.status.replaceAll('_',' ')}</span></div><div className="order-card-meta">₹{order.total} · {order.items?.length ?? 0} item(s)</div><small>{new Date(order.createdAt).toLocaleString()}</small><button onClick={() => sendMessage(`Track my order ${order.id}`)}>Track with Genie <ArrowUp size={12} /></button></div>) : <div className="empty-state"><div><Clock3 size={24} /></div><strong>No orders yet</strong><p>Completed orders will appear here.</p></div>}
            </div>
          )}
          <div className="profile-summary">
            <div className="eyebrow">SAVED PREFERENCES</div>
            <div className="preference-row"><span>Diet</span><strong>{profile?.diet ?? '—'}</strong></div>
            <div className="preference-row"><span>Allergens</span><strong>{profile?.allergens?.length ? profile.allergens.join(', ') : 'None listed'}</strong></div>
            <div className="preference-row"><span>Budget</span><strong>₹{profile?.budget ?? '—'}</strong></div>
            <button className="edit-profile" onClick={() => setProfileOpen(true)}>Edit preferences <ArrowUp size={12} /></button>
          </div>
          <div className="side-footer"><span className="status-dot" /> COMMERCE API ONLINE</div>
        </aside>
        <button className="mobile-panel-toggle" onClick={() => setMobilePanel(true)}><ShoppingBag size={17} /> Order desk <span>{cart?.itemCount ?? 0}</span></button>
      </main>

      {profileOpen && profileDraft && (
        <div className="modal-backdrop" onClick={() => setProfileOpen(false)}>
          <div className="profile-modal" onClick={e => e.stopPropagation()}>
            <div className="modal-head"><div><div className="eyebrow">YOUR ACCOUNT</div><h3>Food preferences</h3></div><button className="icon-button" onClick={() => setProfileOpen(false)}><X size={18} /></button></div>
            <label>City<select value={profileDraft.city} onChange={e => setProfileDraft({ ...profileDraft, city: e.target.value })}>{['Bengaluru','Mumbai','Delhi','Hyderabad','Chennai','Pune'].map(city => <option key={city}>{city}</option>)}</select></label>
            <label>Diet<select value={profileDraft.diet} onChange={e => setProfileDraft({ ...profileDraft, diet: e.target.value })}><option value="veg">Vegetarian</option><option value="jain">Jain</option><option value="eggetarian">Eggetarian</option><option value="nonveg">Non-vegetarian</option></select></label>
            <label>Allergens <input value={profileDraft.allergens.join(', ')} onChange={e => setProfileDraft({ ...profileDraft, allergens: e.target.value.split(',').map(x => x.trim()).filter(Boolean) })} placeholder="Peanut, dairy, shellfish" /></label>
            <label>Default budget (₹) <input type="number" min="1" max="100000" value={profileDraft.budget} onChange={e => setProfileDraft({ ...profileDraft, budget: Number(e.target.value) })} /></label>
            <label>Delivery address <input value={profileDraft.address ?? ''} onChange={e => setProfileDraft({ ...profileDraft, address: e.target.value })} placeholder="House, street, area, city" /></label>
            <button className="outline-button location-button" type="button" onClick={useCurrentLocation} disabled={locating}><MapPin size={14} /> {locating ? 'Getting location…' : 'Use my current location'}</button>
            {locationStatus && <p className="location-status" role="status">{locationStatus}</p>}
            <div className="coordinate-grid"><label>Latitude<input type="number" step="any" value={profileDraft.lat ?? ''} onChange={e => setProfileDraft({ ...profileDraft, lat: e.target.value === '' ? null : Number(e.target.value) })} /></label><label>Longitude<input type="number" step="any" value={profileDraft.lng ?? ''} onChange={e => setProfileDraft({ ...profileDraft, lng: e.target.value === '' ? null : Number(e.target.value) })} /></label></div>
            <div className="modal-actions"><button className="outline-button" onClick={() => setProfileOpen(false)}>Cancel</button><button className="primary-button" onClick={saveProfile}>Save preferences <Check size={15} /></button></div>
          </div>
        </div>
      )}
    </div>
  );
}
