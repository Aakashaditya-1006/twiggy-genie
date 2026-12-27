import { createElement, Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ArrowUp, Check, ChefHat, CircleHelp, Clock3, CreditCard, Heart, LoaderCircle,
  LogOut, MapPin, MessageSquare, Minus, Plus, ShieldCheck, ShieldAlert, ShoppingBag,
  Sparkles, Utensils, X, Search, SlidersHorizontal, Star, ChevronLeft, RefreshCw
} from 'lucide-react';

const API = (import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:4000').replace(/\/$/, '');
const MCP = (import.meta.env.VITE_MCP_BASE_URL ?? '').replace(/\/$/, '');
type Profile = {
  city: string; diet: string; allergens: string[]; budget: number;
  address?: string | null; lat?: number | null; lng?: number | null;
};
type Cart = { id: string; items: Array<any>; itemCount: number; total: number };
type ChatMessage = { role: 'user' | 'assistant'; content: string };
type ChatSession = { id: string; title: string; createdAt?: string; updatedAt?: string; preview?: string };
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

type FoodImageKind = 'dish' | 'cuisine';

const FOOD_IMAGES: Array<{ match: RegExp; src: string; label: string }> = [
  { match: /masala dosa|mysore masala dosa|rava dosa|ghee roast dosa|plain dosa|\bdosa\b/i, src: 'https://images.unsplash.com/photo-1743615467363-250466982515?auto=format&fit=crop&w=900&q=85', label: 'Masala dosa with chutneys' },
  { match: /\bidli\b|thatte idli/i, src: 'https://images.unsplash.com/photo-1589302168068-964664d93dc0?auto=format&fit=crop&w=900&q=85', label: 'South Indian idli' },
  { match: /medu vada|\bvada\b|\bvadai\b/i, src: 'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=900&q=85', label: 'Indian vada' },
  { match: /chicken biryani|mutton biryani|hyderabadi biryani|dum biryani|\bbiryani\b/i, src: 'https://images.unsplash.com/photo-1559528896-c5310744cce8?auto=format&fit=crop&w=900&q=85', label: 'Biryani' },
  { match: /paneer butter masala|paneer makhani|butter paneer/i, src: 'https://images.unsplash.com/photo-1631452180519-c014fe946bc7?auto=format&fit=crop&w=900&q=85', label: 'Paneer butter masala' },
  { match: /shahi paneer|kadai paneer|palak paneer|paneer tikka|\bpaneer\b/i, src: 'https://images.unsplash.com/photo-1631452180519-c014fe946bc7?auto=format&fit=crop&w=900&q=85', label: 'Paneer curry' },
  { match: /butter chicken|chicken tikka masala|chicken curry|\bchicken masala\b/i, src: 'https://images.unsplash.com/photo-1603894584373-5ac82b2ae398?auto=format&fit=crop&w=900&q=85', label: 'Chicken curry' },
  { match: /gulab jamun|jamun/i, src: 'https://images.unsplash.com/photo-1666190092159-3171cf0fbb12?auto=format&fit=crop&w=900&q=85', label: 'Gulab jamun' },
  { match: /margherita pizza|pizza|calzone/i, src: 'https://images.unsplash.com/photo-1581873372796-635b67ca2008?auto=format&fit=crop&w=900&q=85', label: 'Pizza' },
  { match: /burger|cheeseburger|hamburger/i, src: 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=900&q=85', label: 'Burger' },
  { match: /pasta|spaghetti|lasagna|alfredo/i, src: 'https://images.unsplash.com/photo-1473093295043-cdd812d0e601?auto=format&fit=crop&w=900&q=85', label: 'Pasta' },
  { match: /hakka noodles|noodles|chow mein|manchurian/i, src: 'https://images.unsplash.com/photo-1585032226651-759b368d7246?auto=format&fit=crop&w=900&q=85', label: 'Noodles' },
  { match: /samosa|kachori|pakora|pakoda|bhajiya/i, src: 'https://images.unsplash.com/photo-1601050690117-94f5f6fa8bd7?auto=format&fit=crop&w=900&q=85', label: 'Indian snacks' },
  { match: /ice cream|gelato|kulfi/i, src: 'https://images.unsplash.com/photo-1563805042-7684c019e1cb?auto=format&fit=crop&w=900&q=85', label: 'Ice cream' },
  { match: /cake|cheesecake|brownie|pastry|dessert/i, src: 'https://images.unsplash.com/photo-1563729784474-d77dbb933a9e?auto=format&fit=crop&w=900&q=85', label: 'Dessert' },
  { match: /salad|healthy bowl|poke bowl/i, src: 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=900&q=85', label: 'Fresh salad' }
];

const CUISINE_IMAGES: Array<{ match: RegExp; src: string; label: string }> = [
  { match: /south indian|tamil|kerala|andhra|udupi/i, src: 'https://images.unsplash.com/photo-1743615467363-250466982515?auto=format&fit=crop&w=900&q=85', label: 'South Indian cuisine' },
  { match: /north indian|punjabi|mughlai|indian/i, src: 'https://images.unsplash.com/photo-1565557623262-b51c2513a641?auto=format&fit=crop&w=900&q=85', label: 'North Indian cuisine' },
  { match: /biryani|hyderabadi/i, src: 'https://images.unsplash.com/photo-1559528896-c5310744cce8?auto=format&fit=crop&w=900&q=85', label: 'Biryani' },
  { match: /italian|pizza/i, src: 'https://images.unsplash.com/photo-1581873372796-635b67ca2008?auto=format&fit=crop&w=900&q=85', label: 'Italian cuisine' },
  { match: /burger|american|fast food/i, src: 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=900&q=85', label: 'Fast food' },
  { match: /chinese|asian|thai|japanese|noodle/i, src: 'https://images.unsplash.com/photo-1585032226651-759b368d7246?auto=format&fit=crop&w=900&q=85', label: 'Asian cuisine' },
  { match: /dessert|bakery|sweet|ice cream/i, src: 'https://images.unsplash.com/photo-1563729784474-d77dbb933a9e?auto=format&fit=crop&w=900&q=85', label: 'Desserts and bakery' },
  { match: /healthy|salad|continental/i, src: 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=900&q=85', label: 'Fresh food' }
];

function foodImageFor(value: string, kind: FoodImageKind = 'dish') {
  const rules = kind === 'cuisine' ? CUISINE_IMAGES : FOOD_IMAGES;
  return rules.find(rule => rule.match.test(value)) ?? null;
}

const RESTAURANT_CARD_IMAGES = [
  'https://images.unsplash.com/photo-1555939594-58d7cb561ad1?auto=format&fit=crop&w=900&q=85',
  'https://images.unsplash.com/photo-1565557623262-b51c2513a641?auto=format&fit=crop&w=900&q=85',
  'https://images.unsplash.com/photo-1546833999-b9f581a1996d?auto=format&fit=crop&w=900&q=85',
  'https://images.unsplash.com/photo-1567188040759-fb8a883dc6d8?auto=format&fit=crop&w=900&q=85',
  'https://images.unsplash.com/photo-1589302168068-964664d93dc0?auto=format&fit=crop&w=900&q=85',
  'https://images.unsplash.com/photo-1603894584373-5ac82b2ae398?auto=format&fit=crop&w=900&q=85',
  'https://images.unsplash.com/photo-1559528896-c5310744cce8?auto=format&fit=crop&w=900&q=85',
  'https://images.unsplash.com/photo-1631452180519-c014fe946bc7?auto=format&fit=crop&w=900&q=85',
  'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=900&q=85',
  'https://images.unsplash.com/photo-1581873372796-635b67ca2008?auto=format&fit=crop&w=900&q=85',
  'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=900&q=85',
  'https://images.unsplash.com/photo-1473093295043-cdd812d0e601?auto=format&fit=crop&w=900&q=85',
  'https://images.unsplash.com/photo-1585032226651-759b368d7246?auto=format&fit=crop&w=900&q=85',
  'https://images.unsplash.com/photo-1601050690117-94f5f6fa8bd7?auto=format&fit=crop&w=900&q=85',
  'https://images.unsplash.com/photo-1563805042-7684c019e1cb?auto=format&fit=crop&w=900&q=85',
  'https://images.unsplash.com/photo-1563729784474-d77dbb933a9e?auto=format&fit=crop&w=900&q=85',
  'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=900&q=85',
  'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=900&q=85',
  'https://images.unsplash.com/photo-1515003197210-e0cd7184f8b5?auto=format&fit=crop&w=900&q=85',
  'https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&w=900&q=85'
];

function FoodImage({ value, kind = 'dish', variant }: { value: string; kind?: FoodImageKind; variant?: number }) {
  const matchedImage = foodImageFor(value, kind);
  const image = variant == null ? matchedImage : { src: RESTAURANT_CARD_IMAGES[variant % RESTAURANT_CARD_IMAGES.length], label: value + ' restaurant food' };
  const [failed, setFailed] = useState(false);
  if (!image || failed) {
    return <div className="food-card-image food-image-placeholder" role="img" aria-label={'No verified photo available for ' + value}>
      <Utensils size={22} />
      <span>Photo unavailable</span>
    </div>;
  }
  return <div className="food-image-frame">
    <img className="food-card-image" src={image.src} alt={image.label} loading="lazy" onError={() => setFailed(true)} />
  </div>;
}

function followUpPrompts(content: string) {
  const value = content.toLowerCase();
  if (/cart|subtotal|added to your cart|cart is empty/.test(value)) {
    return [
      ['Review my cart', 'Please review my current cart and tell me the subtotal. Do not place an order.'],
      ['Find a side dish', 'Suggest one suitable side dish for my current cart. Do not add it yet.'],
      ['Prepare checkout', 'Prepare an order preview for my current cart. Do not place the order.']
    ];
  }
  if (/menu|dish|spice|jain|vegetarian|allergen/.test(value)) {
    return [
      ['More options', 'Show me more dishes that match my saved food preferences.'],
      ['Under ₹300', 'Find suitable dishes under ₹300.'],
      ['Mild options', 'Show dishes with low spice levels.']
    ];
  }
  if (/restaurant|nearby|delivery|cuisine|found|options/.test(value)) {
    return [
      ['Show a menu', 'Show me the menu of the best matching restaurant.'],
      ['Compare choices', 'Compare the best matching restaurants by rating, price and estimated delivery time.'],
      ['Cheaper options', 'Find lower-priced restaurants that still match my preferences.']
    ];
  }
  return [
    ['Find restaurants', 'Find restaurants that match my saved food preferences.'],
    ['Surprise me', 'Recommend something popular that matches my saved food preferences and budget.'],
    ['Browse cuisines', 'Show me restaurant options across different cuisines.']
  ];
}

function chatTitleFromMessages(messages: ChatMessage[]) {
  const first = messages.find(message => message.role === 'user')?.content?.trim() ?? '';
  if (!first) return 'New chat';
  const cleaned = first
    .replace(/^(hey|hi|hello|please|can you|could you|i want|i need)\b[,: -]*/i, '')
    .replace(/\s+/g, ' ')
    .replace(/[.!?]+$/, '')
    .trim();
  const title = cleaned || first;
  return title.length > 42 ? title.slice(0, 41).trimEnd() + '…' : title;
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
      blocks.push(createElement('div', { className: 'answer-list', key: 'table-' + blocks.length },
        ...rows.map((row, ri) => createElement('article', { className: 'answer-list-item', key: ri },
          createElement('strong', null, ...renderInline(row[0] ?? headers[0] ?? '', 'answer-title-' + ri)),
          createElement('p', null, ...renderInline(row.slice(1).filter(Boolean).join(' · '), 'answer-detail-' + ri))))));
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
  const [activeView, setActiveView] = useState<'home' | 'explore' | 'genie' | 'orders'>('genie');
  const [profile, setProfile] = useState<Profile | null>(null);
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [authForm, setAuthForm] = useState({ email: '', password: '', name: '', city: 'Bengaluru' });
  const [authError, setAuthError] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [orderConfirmBusy, setOrderConfirmBusy] = useState(false);
  const [orderStatusMessage, setOrderStatusMessage] = useState('');
  const [profileError, setProfileError] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatSessions, setChatSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState('');
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [sessionActionBusy, setSessionActionBusy] = useState(false);
  const [draft, setDraft] = useState('');
  const [guidedCuisine, setGuidedCuisine] = useState('Any cuisine');
  const [guidedMood, setGuidedMood] = useState('Any spice');
  const [guidedBudget, setGuidedBudget] = useState('No cap');
  const [toolHistory, setToolHistory] = useState<ToolHistory[]>([]);
  const [toolEvents, setToolEvents] = useState<ToolEvent[]>([]);
  const [cart, setCart] = useState<Cart | null>(null);
  const [orders, setOrders] = useState<any[]>([]);
  const [favoriteRestaurants, setFavoriteRestaurants] = useState<any[]>([]);
  const [favoriteDishes, setFavoriteDishes] = useState<any[]>([]);
  const [favoriteBusy, setFavoriteBusy] = useState<string | null>(null);
  const [reorderBusy, setReorderBusy] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [mcpHealth, setMcpHealth] = useState<'checking' | 'online' | 'offline' | 'unconfigured'>('checking');
  const [chatError, setChatError] = useState('');
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileDraft, setProfileDraft] = useState<Profile | null>(null);
  const [locationStatus, setLocationStatus] = useState('');
  const [locating, setLocating] = useState(false);
  const [explorerOpen, setExplorerOpen] = useState(false);
  const [restaurants, setRestaurants] = useState<any[]>([]);
  const [restaurantOffset, setRestaurantOffset] = useState(0);
  const [restaurantTotal, setRestaurantTotal] = useState(0);
  const [restaurantLoading, setRestaurantLoading] = useState(false);
  const [restaurantError, setRestaurantError] = useState('');
  const [restaurantQuery, setRestaurantQuery] = useState('');
  const [cuisineFilter, setCuisineFilter] = useState('');
  const [ratingFilter, setRatingFilter] = useState('0');
  const [priceFilter, setPriceFilter] = useState('');
  const [distanceFilter, setDistanceFilter] = useState('');
  const [etaFilter, setEtaFilter] = useState('');
  const [restaurantSort, setRestaurantSort] = useState('recommended');
  const [selectedRestaurant, setSelectedRestaurant] = useState<any | null>(null);
  const [menuItems, setMenuItems] = useState<any[]>([]);
  const [menuLoading, setMenuLoading] = useState(false);
  const [menuError, setMenuError] = useState('');
  const [menuMaxPrice, setMenuMaxPrice] = useState('');
  const [menuMaxSpice, setMenuMaxSpice] = useState('');
  const [menuMaxPrep, setMenuMaxPrep] = useState('');
  const [addingDish, setAddingDish] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'cart' | 'orders' | 'favorites'>('cart');
  const [mobilePanel, setMobilePanel] = useState(false);
  const [showTools, setShowTools] = useState(true);
  const [trackedOrder, setTrackedOrder] = useState<any | null>(null);
  const [trackingBusy, setTrackingBusy] = useState(false);
  const [trackingError, setTrackingError] = useState('');
  const [savedAddresses, setSavedAddresses] = useState<any[]>([]);
  const [editingAddressId, setEditingAddressId] = useState<string | null>(null);
  const [editAddressDraft, setEditAddressDraft] = useState({ label: '', recipient: '', phone: '', addressLine: '', city: 'Bengaluru' });
  const [addressDraft, setAddressDraft] = useState({ label: 'Home', recipient: '', phone: '', addressLine: '', city: 'Bengaluru', isDefault: false });
  const [addressBusy, setAddressBusy] = useState(false);
  const [addressFormOpen, setAddressFormOpen] = useState(false);
  const [addressError, setAddressError] = useState('');
  const authEpochRef = useRef(0);
  const messagesEnd = useRef<HTMLDivElement>(null);
  const toolHistoryRef = useRef<ToolHistory[]>([]);
  const messagesRef = useRef<ChatMessage[]>([]);

  useEffect(() => {
    let cancelled = false;
    // Wake the free-tier API and its database as soon as the sign-in page loads,
    // rather than making the first user action pay the cold-start delay.
    void fetch(`${API}/health`, { signal: AbortSignal.timeout(45000) }).catch(() => undefined);
    const checkMcpHealth = async () => {
      try {
        const response = await fetch(`${API}/api/mcp/health`, { signal: AbortSignal.timeout(15000), cache: 'no-store' });
        const body = await response.json().catch(() => ({}));
        if (!cancelled) setMcpHealth(response.ok && body.ok === true ? 'online' : 'offline');
      } catch {
        if (!cancelled) setMcpHealth('offline');
      }
    };
    void checkMcpHealth();
    const interval = window.setInterval(() => void checkMcpHealth(), 30000);
    return () => { cancelled = true; window.clearInterval(interval); };
  }, []);

  useEffect(() => { toolHistoryRef.current = toolHistory; }, [toolHistory]);
  useEffect(() => { messagesRef.current = messages; }, [messages]);
  useEffect(() => { messagesEnd.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages, toolEvents]);

  // The order simulator advances status on the server. Keep an open tracking
  // view synchronized without requiring the user to press Refresh repeatedly.
  useEffect(() => {
    if (!token || !trackedOrder?.id || ['DELIVERED', 'CANCELLED'].includes(trackedOrder.status)) return;
    let cancelled = false;
    const timer = window.setInterval(async () => {
      try {
        const result = await api('/api/orders/' + encodeURIComponent(trackedOrder.id), token);
        if (!cancelled && result.order) setTrackedOrder(result.order);
      } catch (error) {
        if (!cancelled) setTrackingError(error instanceof Error ? error.message : 'Could not refresh order status');
      }
    }, 10000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [token, trackedOrder?.id, trackedOrder?.status]);

  const refreshData = useCallback(async (auth: string) => {
    setSessionsLoading(true);
    try {
      const requestEpoch = authEpochRef.current;
      const [p, c, o, f, d, sessionResult] = await Promise.all([
        api('/api/profile', auth),
        api('/api/cart', auth),
        api('/api/orders', auth),
        api('/api/favorites/restaurants', auth),
        api('/api/favorites/dishes', auth),
        api('/api/chat/sessions', auth)
      ]);
      if (requestEpoch !== authEpochRef.current) return;
      setProfile(p.profile);
      setProfileDraft(p.profile);
      setCart(c.cart);
      setOrders(o.orders);
      setFavoriteRestaurants(f.favorites ?? []);
      setFavoriteDishes(d.favorites ?? []);
      const sessions: ChatSession[] = sessionResult.sessions ?? [];
      setChatSessions(sessions);
      if (sessions.length) {
        const current = sessions[0];
        setActiveSessionId(current.id);
        const selected = await api('/api/chat/sessions/' + current.id, auth);
        if (requestEpoch !== authEpochRef.current) return;
        const history = (selected.messages ?? []).map((message: any) => ({ role: message.role, content: message.content }));
        messagesRef.current = history;
        setMessages(history);
      } else {
        const created = await api('/api/chat/sessions', auth, { method: 'POST', body: JSON.stringify({}) });
        if (requestEpoch !== authEpochRef.current) return;
        const session = created.session as ChatSession;
        setChatSessions([session]);
        setActiveSessionId(session.id);
        messagesRef.current = [];
        setMessages([]);
      }
    } finally {
      setSessionsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!token) return;
    const requestEpoch = authEpochRef.current;
    refreshData(token).catch(error => {
      if (requestEpoch !== authEpochRef.current) return;
      setAuthError(error.message);
      sessionStorage.removeItem('twiggy_token');
      setToken('');
    });
  }, [token, refreshData]);

  const visibleRestaurants = useMemo(() => {
    const query = restaurantQuery.trim().toLowerCase();
    const filtered = restaurants.filter(restaurant =>
      !query || `${restaurant.name} ${restaurant.cuisine} ${restaurant.description ?? ''}`.toLowerCase().includes(query)
    );
    return filtered.sort((a, b) => {
      if (restaurantSort === 'rating') return Number(b.rating ?? 0) - Number(a.rating ?? 0);
      if (restaurantSort === 'price') return Number(a.priceBand ?? 99) - Number(b.priceBand ?? 99);
      if (restaurantSort === 'distance') return Number(a.distanceKm ?? 9999) - Number(b.distanceKm ?? 9999);
      if (restaurantSort === 'name') return String(a.name).localeCompare(String(b.name));
      return Number(b.rating ?? 0) - Number(a.rating ?? 0);
    });
  }, [restaurants, restaurantQuery, restaurantSort]);

  async function clearRestaurantFilters() {
    setRestaurantQuery('');
    setRestaurantOffset(0);
    setCuisineFilter('');
    setRatingFilter('0');
    setPriceFilter('');
    setDistanceFilter('');
    setEtaFilter('');
    setRestaurantSort('recommended');
    if (!token || !profile) return;
    setRestaurantLoading(true);
    setRestaurantError('');
    try {
      const result = await api(`/api/restaurants?${new URLSearchParams({ city: profile.city, limit: '50', offset: '0' }).toString()}`, token);
      setRestaurants(result.restaurants ?? []);
      setRestaurantOffset(0);
      setRestaurantTotal(Number(result.pagination?.total ?? result.restaurants?.length ?? 0));
    } catch (error) {
      setRestaurantError(error instanceof Error ? error.message : 'Could not load restaurants');
      setRestaurants([]);
    } finally {
      setRestaurantLoading(false);
    }
  }

  const latestPreview = useMemo(() => {
    return [...toolHistory].reverse().find(item => item.name === 'preview_order' && item.result?.confirmationId)?.result ?? null;
  }, [toolHistory]);

  const approvalCount = useMemo(() => {
    if (!latestPreview) return 0;
    const entry = [...toolHistory].reverse().find(item => item.name === 'preview_order' && item.result?.confirmationId);
    const after = messages.filter(message => message.role === 'user').slice(entry?.userMessageCountAtCall ?? 0);
    return after.filter(message => /^(yes|y|yeah|yep|sure|confirm|confirmed|go ahead|proceed|place the order|do it|approved)[.! ]*$/i.test(message.content.trim())).length;
  }, [latestPreview, messages, toolHistory]);

  async function confirmOrder() {
    if (!token || !latestPreview?.confirmationId || orderConfirmBusy) return;
    if (latestPreview.requiresAdditionalHighValueApproval) {
      void sendMessage('yes');
      return;
    }
    setOrderConfirmBusy(true);
    setOrderStatusMessage('');
    setChatError('');
    try {
      const result = await api('/api/orders', token, {
        method: 'POST',
        body: JSON.stringify({ confirmationId: latestPreview.confirmationId })
      });
      const [cartResult, orderResult] = await Promise.all([api('/api/cart', token), api('/api/orders', token)]);
      setCart(cartResult.cart);
      setOrders(orderResult.orders ?? []);
      setToolHistory([]);
      toolHistoryRef.current = [];
      setOrderStatusMessage(`Order placed successfully. Order ID: ${result.order?.id ?? 'confirmed'}.`);
      setActiveTab('orders');
      setMobilePanel(false);
    } catch (error) {
      setChatError(error instanceof Error ? error.message : 'Could not place order. Your cart has not been cleared.');
    } finally {
      setOrderConfirmBusy(false);
    }
  }

  async function authenticate() {
    if (authBusy) return;
    setAuthBusy(true);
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
      authEpochRef.current += 1;
      sessionStorage.setItem('twiggy_token', body.token);
      setToken(body.token);
      const greeting = [{ role: 'assistant' as const, content: `Hello${body.user?.name ? ` ${body.user.name}` : ''}. Tell me what you would like to eat, and I will check restaurants and menus against your profile.` }];
      messagesRef.current = greeting;
      setMessages(greeting);
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : 'Authentication failed');
    } finally {
      setAuthBusy(false);
    }
  }

  function logout() {
    authEpochRef.current += 1;
    sessionStorage.removeItem('twiggy_token');
    setToken('');
    setProfile(null);
    setProfileDraft(null);
    setMessages([]);
    setBusy(false);
    messagesRef.current = [];
    setChatSessions([]);
    setActiveSessionId('');
    setSessionsLoading(false);
    setSessionActionBusy(false);
    setDraft('');
    setToolHistory([]);
    toolHistoryRef.current = [];
    setToolEvents([]);
    setCart(null);
    setOrders([]);
    setFavoriteRestaurants([]);
    setFavoriteDishes([]);
    setFavoriteBusy(null);
    setReorderBusy(null);
    setTrackedOrder(null);
    setTrackingError('');
    setSavedAddresses([]);
    setEditingAddressId(null);
    setAddressError('');
    setProfileError('');
    setChatError('');
    setAuthError('');
    setRestaurants([]);
    setRestaurantOffset(0);
    setRestaurantTotal(0);
    setRestaurantError('');
    setSelectedRestaurant(null);
    setMenuItems([]);
    setMenuError('');
    setProfileOpen(false);
    setExplorerOpen(false);
    setActiveView('genie');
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
    setProfileError('');
    try {
      const body = {
        city: profileDraft.city,
        diet: profileDraft.diet,
        allergens: profileDraft.allergens,
        budget: Number(profileDraft.budget),
        address: profileDraft.address?.trim() || null,
        ...(profileDraft.lat != null && profileDraft.lng != null ? { lat: Number(profileDraft.lat), lng: Number(profileDraft.lng) } : {})
      };
      const response = await api('/api/profile', token, { method: 'PATCH', body: JSON.stringify(body) });
      setProfile(response.profile);
      setProfileDraft(response.profile);
      setProfileOpen(false);
    } catch (error) {
      setProfileError(error instanceof Error ? error.message : 'Could not save profile');
    }
  }

  async function loadRestaurants(offset = 0) {
    if (!token || !profile) return;
    setRestaurantLoading(true); setRestaurantError('');
    try {
      const params = new URLSearchParams({ city: profile.city, limit: '50', offset: String(offset) });
      if (cuisineFilter) params.set('cuisine', cuisineFilter);
      if (ratingFilter !== '0') params.set('minRating', ratingFilter);
      if (priceFilter) params.set('maxPriceBand', priceFilter);
      // The API applies the saved diet as a dish-eligibility filter. Do not request strict vegetarian-only venues here: mixed-menu restaurants can still offer safe vegetarian dishes.
      if (distanceFilter || etaFilter) {
        if (profile.lat == null || profile.lng == null) throw new Error('Save your current coordinates in Food preferences before using distance or ETA filters.');
      }
      if (distanceFilter) params.set('maxDistanceKm', distanceFilter);
      if (etaFilter) params.set('maxEtaMinutes', etaFilter);
      const result = await api(`/api/restaurants?${params.toString()}`, token);
      setRestaurants(result.restaurants ?? []);
      setRestaurantOffset(offset);
      setRestaurantTotal(Number(result.pagination?.total ?? result.restaurants?.length ?? 0));
    } catch (error) { setRestaurantError(error instanceof Error ? error.message : 'Could not load restaurants'); setRestaurants([]); }
    finally { setRestaurantLoading(false); }
  }

  async function loadMenu(restaurant: any) {
    if (!token) return;
    setSelectedRestaurant(restaurant); setMenuLoading(true); setMenuError(''); setMenuItems([]);
    try {
      const params = new URLSearchParams({ limit: '100' });
      if (profile?.diet === 'jain') params.set('jainFriendly', 'true');
      if (menuMaxPrice) params.set('maxPrice', menuMaxPrice);
      if (menuMaxSpice) params.set('maxSpiceLevel', menuMaxSpice);
      if (menuMaxPrep) params.set('maxPrepMinutes', menuMaxPrep);
      if (profile?.allergens?.length) params.set('excludeAllergens', profile.allergens.join(','));
      const result = await api(`/api/restaurants/${encodeURIComponent(restaurant.id)}/menu?${params.toString()}`, token);
      setMenuItems(result.dishes ?? []);
    } catch (error) { setMenuError(error instanceof Error ? error.message : 'Could not load menu'); }
    finally { setMenuLoading(false); }
  }

  async function openProfileEditor() {
    setProfileOpen(true); setAddressError('');
    if (!token) return;
    try { const result = await api('/api/addresses', token); setSavedAddresses(result.addresses ?? []); }
    catch (error) { setAddressError(error instanceof Error ? error.message : 'Could not load saved addresses'); }
  }

  async function addSavedAddress() {
    if (!token) return;
    setAddressBusy(true); setAddressError('');
    try {
      const result = await api('/api/addresses', token, { method: 'POST', body: JSON.stringify(addressDraft) });
      const list = await api('/api/addresses', token); setSavedAddresses(list.addresses ?? []);
      if (result.address?.isDefault) { const p = await api('/api/profile', token); setProfile(p.profile); setProfileDraft(p.profile); }
      setAddressDraft({ label: 'Home', recipient: '', phone: '', addressLine: '', city: profile?.city ?? 'Bengaluru', isDefault: false });
      setAddressFormOpen(false);
    } catch (error) { setAddressError(error instanceof Error ? error.message : 'Could not save address'); }
    finally { setAddressBusy(false); }
  }

  function beginEditSavedAddress(address: any) {
    setEditingAddressId(address.id);
    setEditAddressDraft({
      label: address.label ?? '',
      recipient: address.recipient ?? '',
      phone: address.phone ?? '',
      addressLine: address.addressLine ?? '',
      city: address.city ?? profile?.city ?? 'Bengaluru'
    });
    setAddressError('');
  }

  async function saveEditedAddress() {
    if (!token || !editingAddressId) return;
    setAddressBusy(true); setAddressError('');
    try {
      await api(`/api/addresses/${encodeURIComponent(editingAddressId)}`, token, {
        method: 'PATCH', body: JSON.stringify(editAddressDraft)
      });
      const [list, p] = await Promise.all([api('/api/addresses', token), api('/api/profile', token)]);
      setSavedAddresses(list.addresses ?? []);
      setProfile(p.profile);
      setProfileDraft(p.profile);
      setEditingAddressId(null);
    } catch (error) {
      setAddressError(error instanceof Error ? error.message : 'Could not update saved address');
    } finally {
      setAddressBusy(false);
    }
  }

  async function makeAddressDefault(id: string) {
    if (!token) return; setAddressBusy(true); setAddressError('');
    try { await api(`/api/addresses/${encodeURIComponent(id)}`, token, { method: 'PATCH', body: JSON.stringify({ isDefault: true }) }); const [list,p] = await Promise.all([api('/api/addresses', token),api('/api/profile',token)]); setSavedAddresses(list.addresses ?? []); setProfile(p.profile); setProfileDraft(p.profile); }
    catch (error) { setAddressError(error instanceof Error ? error.message : 'Could not set default address'); }
    finally { setAddressBusy(false); }
  }

  async function deleteSavedAddress(id: string) {
    if (!token || !window.confirm('Delete this saved address?')) return; setAddressBusy(true); setAddressError('');
    try { await api(`/api/addresses/${encodeURIComponent(id)}`, token, { method: 'DELETE' }); const [list,p] = await Promise.all([api('/api/addresses', token),api('/api/profile',token)]); setSavedAddresses(list.addresses ?? []); setProfile(p.profile); setProfileDraft(p.profile); }
    catch (error) { setAddressError(error instanceof Error ? error.message : 'Could not delete address'); }
    finally { setAddressBusy(false); }
  }

  async function toggleFavoriteRestaurant(restaurantId: string) {
    if (!token) return; setFavoriteBusy(restaurantId);
    try {
      const exists = favoriteRestaurants.some(item => item.restaurantId === restaurantId);
      if (exists) await api(`/api/favorites/restaurants/${encodeURIComponent(restaurantId)}`, token, { method: 'DELETE' });
      else await api(`/api/favorites/restaurants/${encodeURIComponent(restaurantId)}`, token, { method: 'POST' });
      const result = await api('/api/favorites/restaurants', token); setFavoriteRestaurants(result.favorites ?? []);
    } catch (error) { setRestaurantError(error instanceof Error ? error.message : 'Could not update favourites'); }
    finally { setFavoriteBusy(null); }
  }

  async function toggleFavoriteDish(dishId: string) {
    if (!token) return; setFavoriteBusy(dishId);
    try {
      const exists = favoriteDishes.some(item => item.dishId === dishId);
      if (exists) await api(`/api/favorites/dishes/${encodeURIComponent(dishId)}`, token, { method: 'DELETE' });
      else await api(`/api/favorites/dishes/${encodeURIComponent(dishId)}`, token, { method: 'POST' });
      const result = await api('/api/favorites/dishes', token); setFavoriteDishes(result.favorites ?? []);
    } catch (error) { setMenuError(error instanceof Error ? error.message : 'Could not update saved dishes'); }
    finally { setFavoriteBusy(null); }
  }

  async function reorderPreviousOrder(orderId: string) {
    if (!token || !window.confirm('Replace your current cart with the items from this previous order? Items will be rechecked against your current diet and allergen settings.')) return;
    setReorderBusy(orderId); setChatError('');
    try { const result = await api(`/api/orders/${encodeURIComponent(orderId)}/reorder`, token, { method: 'POST' }); invalidateOrderPreview(); setCart(result.cart); setActiveTab('cart'); setMobilePanel(false); setChatError('Previous order items added. Review your cart and create a fresh order preview before confirming.'); }
    catch (error) { setChatError(error instanceof Error ? error.message : 'Could not reorder this order'); }
    finally { setReorderBusy(null); }
  }

  async function openOrderTracking(orderId: string) {
    if (!token) return;
    setTrackingBusy(true); setTrackingError(''); setTrackedOrder(null);
    try { const result = await api(`/api/orders/${encodeURIComponent(orderId)}`, token); setTrackedOrder(result.order); }
    catch (error) { setTrackingError(error instanceof Error ? error.message : 'Could not load order'); }
    finally { setTrackingBusy(false); }
  }

  async function advanceDemoOrder() {
    if (!token || !trackedOrder) return;
    setTrackingBusy(true); setTrackingError('');
    try { const result = await api(`/api/orders/${encodeURIComponent(trackedOrder.id)}/simulate-step`, token, { method: 'POST' }); setTrackedOrder(result.order); await refreshData(token); }
    catch (error) { setTrackingError(error instanceof Error ? error.message : 'Could not advance demo status'); }
    finally { setTrackingBusy(false); }
  }

  async function cancelTrackedOrder() {
    if (!token || !trackedOrder || !window.confirm('Cancel this order?')) return;
    setTrackingBusy(true); setTrackingError('');
    try { const result = await api(`/api/orders/${encodeURIComponent(trackedOrder.id)}/cancel`, token, { method: 'POST' }); setTrackedOrder(result.order); await refreshData(token); }
    catch (error) { setTrackingError(error instanceof Error ? error.message : 'Could not cancel order'); }
    finally { setTrackingBusy(false); }
  }

  function invalidateOrderPreview() {
    toolHistoryRef.current = [];
    setToolHistory([]);
  }

  async function changeCartQuantity(itemId: string, quantity: number) {
    if (!token) return;
    try {
      if (quantity < 1) await api(`/api/cart/items/${encodeURIComponent(itemId)}`, token, { method: 'DELETE' });
      else await api(`/api/cart/items/${encodeURIComponent(itemId)}`, token, { method: 'PATCH', body: JSON.stringify({ quantity }) });
      invalidateOrderPreview();
      const result = await api('/api/cart', token); setCart(result.cart);
    } catch (error) { setChatError(error instanceof Error ? error.message : 'Could not update cart'); }
  }

  async function clearCart() {
    if (!token || !window.confirm('Remove all items from your cart?')) return;
    try { await api('/api/cart', token, { method: 'DELETE' }); invalidateOrderPreview(); const result = await api('/api/cart', token); setCart(result.cart); }
    catch (error) { setChatError(error instanceof Error ? error.message : 'Could not clear cart'); }
  }

  async function addDishToCart(dishId: string) {
    if (!token) return;
    setAddingDish(dishId); setMenuError('');
    try {
      await api('/api/cart/items', token, { method: 'POST', body: JSON.stringify({ dishId, quantity: 1 }) });
      invalidateOrderPreview();
      const result = await api('/api/cart', token);
      setCart(result.cart);
    } catch (error) { setMenuError(error instanceof Error ? error.message : 'Could not add dish to cart'); }
    finally { setAddingDish(null); }
  }

  useEffect(() => {
    if (explorerOpen && profile) void loadRestaurants();
  }, [explorerOpen, profile?.city, profile?.diet]);

  useEffect(() => {
    if (token && profile && restaurants.length === 0 && !restaurantLoading) void loadRestaurants();
  }, [token, profile?.city, profile?.diet]);

  function sendGuidedRequest() {
    const parts = ['Find restaurants and dishes that match my saved food preferences'];
    if (guidedCuisine !== 'Any cuisine') parts.push('prefer ' + guidedCuisine + ' cuisine');
    if (guidedMood !== 'Any spice') parts.push(guidedMood === 'Mild' ? 'with mild spice levels' : 'with spicy dishes');
    if (guidedBudget !== 'No cap') parts.push('under ₹' + guidedBudget);
    parts.push('show me suitable options; do not add anything to my cart yet');
    void sendMessage(parts.join(', ') + '.');
  }

  async function createChatSession() {
    if (!token || busy || sessionActionBusy) return;
    setSessionActionBusy(true);
    try {
      const result = await api('/api/chat/sessions', token, { method: 'POST', body: JSON.stringify({}) });
      const session = result.session as ChatSession;
      setChatSessions(current => [session, ...current]);
      setActiveSessionId(session.id);
      messagesRef.current = []; setMessages([]);
      setToolHistory([]); toolHistoryRef.current = []; setToolEvents([]);
      setChatError(''); setDraft(''); setActiveView('genie');
    } catch (error) {
      setChatError(error instanceof Error ? error.message : 'Could not create a new chat');
    } finally { setSessionActionBusy(false); }
  }

  async function openChatSession(sessionId: string) {
    if (!token || busy || sessionActionBusy || sessionId === activeSessionId) return;
    setSessionActionBusy(true); setSessionsLoading(true);
    try {
      const result = await api('/api/chat/sessions/' + sessionId, token);
      setActiveSessionId(sessionId);
      const history = (result.messages ?? []).map((message: any) => ({ role: message.role, content: message.content }));
      messagesRef.current = history; setMessages(history);
      setToolHistory([]); toolHistoryRef.current = []; setToolEvents([]);
      setChatError(''); setDraft(''); setActiveView('genie');
    } catch (error) {
      setChatError(error instanceof Error ? error.message : 'Could not open this conversation');
    } finally { setSessionActionBusy(false); setSessionsLoading(false); }
  }

  async function deleteChatSession(sessionId: string) {
    if (!token || busy || sessionActionBusy) return;
    if (!window.confirm('Delete this conversation? This cannot be undone.')) return;
    setSessionActionBusy(true);
    try {
      await api('/api/chat/sessions/' + sessionId, token, { method: 'DELETE' });
      const remaining = chatSessions.filter(session => session.id !== sessionId);
      setChatSessions(remaining);
      if (sessionId === activeSessionId) {
        if (remaining.length) {
          const next = await api('/api/chat/sessions/' + remaining[0].id, token);
          setActiveSessionId(remaining[0].id);
          const history = (next.messages ?? []).map((message: any) => ({ role: message.role, content: message.content }));
          messagesRef.current = history; setMessages(history);
        } else {
          const created = await api('/api/chat/sessions', token, { method: 'POST', body: JSON.stringify({}) });
          setChatSessions([created.session]); setActiveSessionId(created.session.id);
          messagesRef.current = []; setMessages([]);
        }
        setToolHistory([]); toolHistoryRef.current = []; setToolEvents([]);
      }
    } catch (error) {
      setChatError(error instanceof Error ? error.message : 'Could not delete this conversation');
    } finally { setSessionActionBusy(false); }
  }

  function syncSessionSummary(sessionId: string, history: ChatMessage[]) {
    const firstUserMessage = history.find(message => message.role === 'user')?.content ?? '';
    const latestMessage = history.at(-1)?.content ?? '';
    setChatSessions(current => current.map(session => session.id === sessionId ? {
      ...session,
      title: chatTitleFromMessages(history),
      preview: latestMessage.slice(0, 120),
      updatedAt: new Date().toISOString()
    } : session).sort((a, b) => String(b.updatedAt ?? '').localeCompare(String(a.updatedAt ?? ''))));
  }

  async function sendMessage(text = draft, retry = false) {
    const value = text.trim();
    if (!value || !token || busy || sessionsLoading || sessionActionBusy) return;
    const requestEpoch = authEpochRef.current;
    let conversationId = activeSessionId;
    if (!conversationId) {
      try {
        const created = await api('/api/chat/sessions', token, { method: 'POST', body: JSON.stringify({}) });
        conversationId = String(created.session.id);
        setActiveSessionId(conversationId);
        setChatSessions(current => [created.session as ChatSession, ...current.filter(item => item.id !== conversationId)]);
      } catch (error) {
        setChatError(error instanceof Error ? error.message : 'Could not start a conversation');
        return;
      }
    }
    setDraft('');
    setChatError('');
    const baseMessages = retry && messagesRef.current.at(-1)?.role === 'assistant' && !messagesRef.current.at(-1)?.content ? messagesRef.current.slice(0, -1) : messagesRef.current;
    const nextMessages = retry ? [...baseMessages, { role: 'assistant' as const, content: '' }] : [...baseMessages, { role: 'user' as const, content: value }, { role: 'assistant' as const, content: '' }];
    messagesRef.current = nextMessages;
    setMessages(nextMessages);
    const requestMessages = nextMessages.slice(0, -1);
    const removedMessageCount = Math.max(0, requestMessages.length - 20);
    const removedUserCount = requestMessages.slice(0, removedMessageCount).filter(message => message.role === 'user').length;
    const requestToolHistory = removedMessageCount > 0
      ? toolHistoryRef.current.map(entry => ({
          ...entry,
          userMessageCountAtCall: Math.max(0, entry.userMessageCountAtCall - removedUserCount)
        }))
      : toolHistoryRef.current;
    if (removedMessageCount > 0) {
      toolHistoryRef.current = requestToolHistory;
      setToolHistory(requestToolHistory);
    }
    setBusy(true);
    const eventIds = new Map<string, string>();

    try {
      const response = await fetch(`${API}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ messages: requestMessages.slice(-20), toolHistory: requestToolHistory })
      });
      if (!response.ok || !response.body) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.error ?? `Agent request failed: ${response.status}`);
      }
      if (requestEpoch !== authEpochRef.current) return;
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let assistantText = '';

      const handleEvent = async (event: string, data: any) => {
        if (requestEpoch !== authEpochRef.current) return;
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
          if (!data.isError && ['search_restaurants', 'get_menu'].includes(data.name)) {
            const raw = data.result?.structuredContent ?? data.result;
            const structured = raw && typeof raw === 'object' ? raw : null;
            if (structured && (data.name === 'search_restaurants' ? Array.isArray((structured as any).restaurants) : Array.isArray((structured as any).dishes))) {
              const entry = { name: data.name, result: structured, userMessageCountAtCall: messagesRef.current.filter(m => m.role === 'user').length };
              setToolHistory(current => { const next = [...current.filter(item => item.name !== data.name), entry]; toolHistoryRef.current = next; return next; });
            }
          }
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
              if (requestEpoch !== authEpochRef.current) return;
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
        if (requestEpoch !== authEpochRef.current) { await reader.cancel(); break; }
        const { value: chunk, done } = await reader.read();
        if (requestEpoch !== authEpochRef.current) { await reader.cancel(); break; }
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
      if (requestEpoch === authEpochRef.current && conversationId) {
        await api('/api/chat/sessions/' + conversationId + '/messages', token, { method: 'PUT', body: JSON.stringify({ messages: messagesRef.current }) });
        if (requestEpoch !== authEpochRef.current) return;
        syncSessionSummary(conversationId, messagesRef.current);
      }
    } catch (error) {
      if (requestEpoch !== authEpochRef.current) return;
      const message = error instanceof Error ? error.message : 'Agent request failed';
      // Keep the user's prompt and a visible failure message in the session.
      // Previously, a failed stream left the user turn only in React state;
      // reloading the page silently discarded it.
      const failedHistory = messagesRef.current.map((item, index) =>
        index === messagesRef.current.length - 1 && item.role === 'assistant' && !item.content.trim()
          ? { ...item, content: 'I could not complete that request. ' + message + ' You can retry or send another message.' }
          : item
      );
      messagesRef.current = failedHistory;
      setMessages(failedHistory);
      let persistenceError = '';
      if (conversationId) {
        try {
          await api('/api/chat/sessions/' + conversationId + '/messages', token, {
            method: 'PUT',
            body: JSON.stringify({ messages: failedHistory })
          });
          syncSessionSummary(conversationId, failedHistory);
        } catch (saveError) {
          persistenceError = ' · Conversation could not be saved: ' + (saveError instanceof Error ? saveError.message : 'unknown error');
        }
      }
      setChatError(message + persistenceError);
    } finally {
      if (requestEpoch === authEpochRef.current) setBusy(false);
      if (requestEpoch === authEpochRef.current && token) {
        try {
          const c = await api('/api/cart', token);
          if (requestEpoch === authEpochRef.current) setCart(c.cart);
        } catch { /* no-op */ }
      }
    }
  }

  if (!token) {
    return (
      <div className="auth-v4 auth-shell">
        <main className="auth-v4-layout">
          <section className="auth-v4-showcase" aria-label="Food photography and Twiggy Genie introduction">
            <div className="auth-v4-showcase-top">
              <span className="auth-v4-wordmark">Twiggy<span>Genie</span></span>
              <span className="auth-v4-top-note">GOOD FOOD. GOOD MOOD.</span>
            </div>
            <div className="auth-v4-editorial">
              <span className="auth-v4-kicker">YOUR FOOD. YOUR WAY.</span>
              <h1>GOOD FOOD.<br /><em>NO GUESSWORK.</em></h1>
              <p>Find something you'll love. Order with confidence.</p>
            </div>
            <div className="auth-v4-food-grid" aria-label="A selection of delicious food">
              <img className="auth-v4-food-main" src="https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=1200&q=90" alt="Juicy cheeseburger" />
              <img src="https://images.unsplash.com/photo-1743615467363-250466982515?auto=format&fit=crop&w=700&q=85" alt="South Indian dosa with chutneys" />
              <img src="https://images.unsplash.com/photo-1603894584373-5ac82b2ae398?auto=format&fit=crop&w=700&q=85" alt="Butter chicken curry" />
            </div>
            <div className="auth-v4-showcase-foot"><span>DISCOVER. DECIDE. ORDER.</span><span>MADE FOR YOUR CRAVINGS</span></div>
          </section>
          <section className="auth-v4-form-panel">
            <div className="auth-v4-card">
              <div className="auth-v4-card-brand">
                <span className="auth-v4-brand-icon"><ChefHat size={21} /></span>
                <span className="auth-v4-brand-name">Twiggy<span>Genie</span></span>
              </div>
              <div className="auth-v4-heading">
                <span className="auth-v4-eyebrow">{authMode === 'login' ? 'WELCOME BACK' : 'START YOUR FOOD JOURNEY'}</span>
                <h2>{authMode === 'login' ? 'Sign in.' : 'Create account.'}</h2>
                <p>{authMode === 'login' ? 'Your next favourite meal is just around the corner.' : 'A better way to find food you will love.'}</p>
              </div>
              <div className="auth-v4-form">
                <div className="auth-v4-tabs">
                  <button className={authMode === 'login' ? 'active' : ''} onClick={() => setAuthMode('login')}>Sign in</button>
                  <button className={authMode === 'signup' ? 'active' : ''} onClick={() => setAuthMode('signup')}>Create account</button>
                </div>
                {authMode === 'signup' && <label>Full name<input value={authForm.name} onChange={e => setAuthForm({ ...authForm, name: e.target.value })} placeholder="Your name" autoComplete="name" /></label>}
                <label>Email address<input type="email" value={authForm.email} onChange={e => setAuthForm({ ...authForm, email: e.target.value })} placeholder="you@example.com" autoComplete="email" /></label>
                <label>Password<input type="password" value={authForm.password} onChange={e => setAuthForm({ ...authForm, password: e.target.value })} placeholder="At least 10 characters" autoComplete={authMode === 'login' ? 'current-password' : 'new-password'} /></label>
                {authMode === 'signup' && <label>City<select value={authForm.city} onChange={e => setAuthForm({ ...authForm, city: e.target.value })}>{['Bengaluru','Mumbai','Delhi','Hyderabad','Chennai','Pune'].map(city => <option key={city}>{city}</option>)}</select></label>}
                {authError && <div className="inline-error">{authError}</div>}
                <button className="auth-v4-submit" onClick={() => void authenticate()} disabled={authBusy}>{authBusy ? 'Connecting…' : authMode === 'login' ? 'Sign in' : 'Create account'} {authBusy ? <LoaderCircle size={17} className="spin" /> : <ArrowUp size={17} />}</button>
              </div>
              <div className="auth-v4-security"><ShieldCheck size={15} /> Your profile and orders are scoped to your account.</div>
              <div className="auth-v4-card-foot"><span>GOOD FOOD. GOOD MOOD.</span><span>EST. 2026</span></div>
            </div>
          </section>
        </main>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand-mark"><span className="brand-icon"><ChefHat size={19} /></span><span>Twiggy<span className="brand-light">Genie</span></span></div>
        <div className="topbar-center"><span className="status-dot" /> COMMERCE AGENT <span className="topbar-divider">/</span> <span className="muted">{profile?.city ?? 'Loading profile'}</span></div>
        <div className="topbar-actions">
          <button className="explore-trigger" onClick={() => { setExplorerOpen(true); setSelectedRestaurant(null); }}> <Utensils size={15} /> Explore restaurants </button>
          <button className="profile-chip" aria-label="Open food preferences" onClick={() => void openProfileEditor()}><span className="avatar">{profile?.diet?.slice(0,1).toUpperCase() ?? 'U'}</span><span>{profile?.diet ?? 'Profile'}</span></button>
          <button className="icon-button" type="button" aria-label="Sign out" title="Sign out" onClick={logout}><LogOut size={17} /></button>
        </div>
      </header>

      <main className="workspace">
        {activeView === 'home' && (
          <section className="home-screen">
            <div className="home-intro">
              <div className="home-kicker"><Sparkles size={14}/> YOUR FOOD, FIGURED OUT</div>
              <h1>A little more<br/><em>delicious.</em></h1>
              <p>Big cravings. Better discoveries. Your food assistant checks every pick against your preferences.</p>
              <button className="home-search" onClick={() => { setActiveView('explore'); setExplorerOpen(true); setSelectedRestaurant(null); }}><Search size={19}/><span>Restaurants, dishes or cuisines</span><ArrowUp size={17}/></button>
            </div>
            <div className="home-section-head"><div><span>START WITH A CRAVING</span><h2>What sounds good?</h2></div><button onClick={() => { setActiveView('explore'); setExplorerOpen(true); setSelectedRestaurant(null); }}>See all <ArrowUp size={14}/></button></div>
            <div className="home-category-grid">
              {[
                ['South Indian','https://images.unsplash.com/photo-1589302168068-964664d93dc0?auto=format&fit=crop&w=1100&q=90','Find South Indian food'],
                ['Street food','https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=1100&q=90','Find street food'],
                ['Tandoor & grill','https://images.unsplash.com/photo-1567188040759-fb8a883dc6d8?auto=format&fit=crop&w=1100&q=90','Find paneer tikka'],
                ['Sweet endings','https://images.unsplash.com/photo-1666190092159-3171cf0fbb12?auto=format&fit=crop&w=1100&q=90','Find desserts']
              ].map(([name,src,prompt]) => <button className="home-category" key={name} onClick={() => { setActiveView('genie'); void sendMessage(prompt); }}><img src={src} alt="" loading="lazy"/><span>{name}</span><ArrowUp size={15}/></button>)}
            </div>
            <div className="home-section-head home-restaurants-head"><div><span>CURATED FOR YOUR CITY</span><h2>Places to try</h2></div><button onClick={() => { setActiveView('explore'); setExplorerOpen(true); setSelectedRestaurant(null); }}>Explore all <ArrowUp size={14}/></button></div>
            {restaurantLoading && restaurants.length === 0 ? <div className="home-loading"><LoaderCircle className="spin" size={18}/> Loading restaurants…</div> : <div className="home-restaurant-grid">
              {restaurants.slice(0,4).map((restaurant, index) => <article className="home-restaurant-card" key={restaurant.id}><FoodImage value={restaurant.cuisine} kind="cuisine" variant={index}/><div className="home-restaurant-info"><div><strong>{restaurant.name}</strong><span>{restaurant.cuisine}</span></div><span className="home-rating"><Star size={12} fill="currentColor"/> {restaurant.rating}</span></div><button onClick={() => { setActiveView('explore'); setExplorerOpen(true); void loadMenu(restaurant); }}>View menu <ArrowUp size={13}/></button></article>)}
              {!restaurantLoading && restaurants.length === 0 && <div className="home-empty">Restaurant recommendations will appear here when the dataset is available.</div>}
            </div>}
            <div className="home-safety"><ShieldCheck size={15}/> Diet and allergen checks run before cart updates.</div>
          </section>
        )}
        {activeView === 'genie' && (
        <section className="chat-column chat-column-v2">
          <aside className="chat-sessions-panel" aria-label="Chat history">
            <div className="chat-sessions-top"><div><span>YOUR WORKSPACE</span><strong>Conversations</strong></div><button type="button" onClick={() => void createChatSession()} disabled={busy || sessionActionBusy} aria-label="Start new chat" title="New chat"><Plus size={17}/></button></div>
            <button type="button" className="chat-new-button" onClick={() => void createChatSession()} disabled={busy || sessionActionBusy}><Plus size={15}/> New conversation</button>
            <div className="chat-session-list">
              {chatSessions.map(session => <div key={session.id} className={'chat-session-item ' + (activeSessionId === session.id ? 'active' : '')}>
                <button type="button" className="chat-session-open" onClick={() => void openChatSession(session.id)} disabled={busy || sessionActionBusy}>
                  <MessageSquare size={15}/><span><strong>{session.title || 'New chat'}</strong><small>{session.preview || 'Start a conversation'}</small></span>
                </button>
                <button type="button" className="chat-session-delete" onClick={() => void deleteChatSession(session.id)} disabled={busy || sessionActionBusy} aria-label="Delete conversation"><X size={13}/></button>
              </div>)}
              {chatSessions.length === 0 && <p className="chat-sessions-empty">Your conversations will appear here.</p>}
            </div>
            <div className="chat-session-foot"><ShieldCheck size={14}/> Private to your account</div>
          </aside>
          <div className="chat-main-v2">
          <div className="conversation-head">
            <div><div className="eyebrow">YOUR FOOD ASSISTANT</div><h2>{chatSessions.find(session => session.id === activeSessionId)?.title || 'What are you in the mood for?'}</h2></div>
            <div className="conversation-meta"><span className={`live-pill mcp-health-${mcpHealth}`} aria-live="polite"><span /> MCP {mcpHealth === "online" ? "ONLINE" : mcpHealth === "offline" ? "OFFLINE" : mcpHealth === "unconfigured" ? "NOT CONFIGURED" : "CHECKING"}</span><span className="muted">Streaming assistant</span><button type="button" className="genie-order-toggle" onClick={() => setMobilePanel(true)} aria-label="Open order desk"><ShoppingBag size={16}/><span>Order desk</span><b>{cart?.itemCount ?? 0}</b></button></div>
          </div>
          <div className="chat-scroll" aria-live="polite" aria-relevant="additions text" aria-busy={busy}>
            {messages.length === 0 && (
              <section className="genie-welcome" aria-label="Start a conversation with Genie">
                <div className="genie-welcome-copy">
                  <span className="genie-welcome-kicker"><Sparkles size={13}/> YOUR PERSONAL FOOD AGENT</span>
                  <h1>What are we<br/><em>eating today?</em></h1>
                  <p>Tell me what you're craving. I'll find options that fit your taste, budget and dietary preferences.</p>
                </div>
                <div className="genie-prompt-grid">
                  <button type="button" onClick={() => void sendMessage("Find vegetarian restaurants in Bengaluru under ₹500 with delivery under 30 minutes.")}>
                    <span className="genie-prompt-icon"><Utensils size={18}/></span><span className="genie-prompt-copy"><strong>Find my next meal</strong><small>Vegetarian, budget and delivery preferences</small></span><ArrowUp size={15}/>
                  </button>
                  <button type="button" onClick={() => void sendMessage("Compare the best-rated restaurants near me by price, cuisine and delivery time.")}>
                    <span className="genie-prompt-icon"><SlidersHorizontal size={18}/></span><span className="genie-prompt-copy"><strong>Compare restaurants</strong><small>Ratings, price, distance and ETA</small></span><ArrowUp size={15}/>
                  </button>
                  <button type="button" onClick={() => void sendMessage("Show me popular South Indian dishes that fit my saved preferences.")}>
                    <span className="genie-prompt-icon"><Heart size={18}/></span><span className="genie-prompt-copy"><strong>Explore something new</strong><small>Discover dishes matched to your taste</small></span><ArrowUp size={15}/>
                  </button>
                  <button type="button" onClick={() => sendMessage("Review my current cart and prepare an order preview. Do not place an order.")}>
                    <span className="genie-prompt-icon"><ShoppingBag size={18}/></span><span className="genie-prompt-copy"><strong>Continue my order</strong><small>Review cart and prepare checkout safely</small></span><ArrowUp size={15}/>
                  </button>
                </div>
              </section>
            )}
            {messages.map((message, index) => (
              <div className={`message-row ${message.role}`} key={index}>
                {message.role === 'assistant' && <div className="assistant-avatar"><Sparkles size={15} /></div>}
                <div className="message-content">
                  <div className="message-label">{message.role === 'assistant' ? 'GENIE' : 'YOU'}</div>
                  <div className="message-bubble">{message.content ? renderMarkdown(message.content) : (busy && index === messages.length - 1 ? <span className="typing"><i /><i /><i /></span> : '')}</div>
                  {message.role === 'assistant' && index === messages.length - 1 && message.content.trim() && !busy && (
                    <div className="assistant-followups" aria-label="Suggested next actions">
                      <span>Next</span>
                      {followUpPrompts(message.content).map(([label, prompt]) => (
                        <button type="button" key={label} onClick={() => void sendMessage(prompt)} disabled={busy}>{label}<ArrowUp size={11} /></button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
            {toolHistory.some(item => item.name === 'search_restaurants' || item.name === 'get_menu') && (
              <section className="genie-structured-results" aria-label="Structured search results">
                {toolHistory.filter(item => item.name === 'search_restaurants' || item.name === 'get_menu').slice(-2).map((entry, entryIndex) => {
                  const result = entry.result ?? {};
                  const rows = entry.name === 'search_restaurants' ? (result.restaurants ?? []) : (result.dishes ?? []);
                  const title = entry.name === 'search_restaurants' ? 'Restaurant matches' : 'Menu matches';
                  return (
                    <div className="genie-result-section" key={entry.name + '-' + entryIndex}>
                      <div className="genie-result-heading"><span>{title}</span><small>{Number(result.total ?? rows.length)} dataset result{Number(result.total ?? rows.length) === 1 ? '' : 's'}</small></div>
                      {rows.length === 0 ? <p className="genie-empty-results">No matching {entry.name === 'search_restaurants' ? 'restaurants' : 'dishes'} were returned for these filters. Try widening one constraint.</p> :
                        <div className="genie-result-grid">
                          {rows.slice(0, 8).map((item: any, itemIndex: number) => {
                            const isRestaurant = entry.name === 'search_restaurants';
                            const id = String(item.id ?? item.restaurantId ?? itemIndex);
                            const eligible = item.eligibleForProfile !== false;
                            const allergens = Array.isArray(item.allergens) ? item.allergens : [];
                            return <article className="genie-result-card" key={id}>
                              <FoodImage value={isRestaurant ? (item.cuisine ?? item.name ?? '') : (item.name ?? item.dishName ?? '')} kind={isRestaurant ? 'cuisine' : 'dish'} variant={isRestaurant ? itemIndex : undefined} />
                              <div className="genie-result-card-copy">
                                <strong>{item.name ?? item.dishName ?? 'Unnamed result'}</strong>
                                <span>{isRestaurant ? [item.cuisine, item.priceBand != null ? 'Price band ' + item.priceBand : null].filter(Boolean).join(' · ') : [item.vegType, item.spiceLevel != null ? 'Spice ' + item.spiceLevel + '/5' : null].filter(Boolean).join(' · ')}</span>
                                <div className="genie-result-meta">
                                  {isRestaurant && item.rating != null && <span>★ {item.rating}</span>}
                                  {!isRestaurant && item.price != null && <span>₹{item.price}</span>}
                                  {!isRestaurant && item.jainFriendly === true && <span>Jain friendly</span>}
                                  {isRestaurant && item.distanceKm != null && <span>{Number(item.distanceKm).toFixed(1)} km</span>}
                                  {isRestaurant && item.isOpen != null && <span>{item.isOpen ? 'Dataset-listed open' : 'Dataset-listed closed'}</span>}
                                  {!isRestaurant && item.prepMinutes != null && <span>{item.prepMinutes} min prep</span>}
                                  {!isRestaurant && <span className={eligible ? 'genie-safe' : 'genie-blocked'}>{eligible ? 'Profile eligible' : 'Not eligible'}</span>}
                                </div>
                                {!isRestaurant && allergens.length > 0 && <small className="genie-allergen-line">Contains: {allergens.join(', ')}</small>}
                              </div>
                              {!isRestaurant && eligible && item.id && <button type="button" disabled={addingDish === item.id} onClick={() => void addDishToCart(item.id)}>{addingDish === item.id ? 'Adding…' : 'Add to cart'}</button>}
                              {isRestaurant && item.id && <button type="button" onClick={() => { const found = restaurants.find(r => r.id === item.id); if (found) void loadMenu(found); else void sendMessage('Show me the menu for ' + (item.name ?? 'this restaurant') + '.'); }}>View menu</button>}
                            </article>;
                          })}
                        </div>}
                    </div>
                  );
                })}
                <p className="genie-data-note">Results are sourced from the challenge dataset. Open status is dataset-provided, not live verification.</p>
              </section>
            )}
            {toolEvents.length > 0 && showTools && (
              <div className="tool-feed">
                <button className="tool-feed-head" onClick={() => setShowTools(false)}><span><span className="tool-pulse" /> TOOL ACTIVITY</span><span>HIDE <X size={12} /></span></button>
                {toolEvents.slice(-8).map(event => (
                  <div className="tool-line" key={event.id}>
                    <span className={`tool-status ${event.status}`}>{event.status === 'running' ? <LoaderCircle size={13} className="spin" /> : event.status === 'success' ? <Check size={13} /> : <X size={13} />}</span>
                    <span className="tool-name">{event.name}</span>
                    <span className="tool-state">{event.status === 'running' ? 'RUNNING' : event.status.toUpperCase()}</span>
                    <details className="tool-detail">
                      <summary>Details</summary>
                      {event.arguments && <pre><strong>INPUT</strong>{'\n'}{JSON.stringify(event.arguments, null, 2)}</pre>}
                      {event.result !== undefined && <pre><strong>OUTPUT</strong>{'\n'}{JSON.stringify(event.result, null, 2)}</pre>}
                    </details>
                  </div>
                ))}
              </div>
            )}
            {toolEvents.length > 0 && !showTools && <button className="show-tools" onClick={() => setShowTools(true)}>Show tool activity ({toolEvents.length})</button>}
            {chatError && <div className="chat-error" role="alert"><CircleHelp size={15} /><span>{chatError}</span><button type="button" onClick={() => { const lastUser = [...messagesRef.current].reverse().find(message => message.role === 'user'); if (lastUser) void sendMessage(lastUser.content, true); }} disabled={busy}>Try again</button></div>}
            <div ref={messagesEnd} />
          </div>
          {orderStatusMessage && <div className="order-success" role="status">{orderStatusMessage}</div>}
          {latestPreview && (
            <div className="preview-banner">
              <div className="preview-banner-head"><span><CreditCard size={15} /> ORDER PREVIEW</span><span className="preview-total">₹{latestPreview.order?.total}</span></div>
              <div className="preview-details">
                {(latestPreview.order?.items ?? []).map((item: any) => <span key={item.dishId}>{item.quantity}× {item.name}</span>)}
                <small><MapPin size={12} /> {latestPreview.order?.deliveryAddress}</small>
              </div>
              {latestPreview.requiresAdditionalHighValueApproval
                ? <button className="confirm-button" disabled={busy || approvalCount >= 2} onClick={() => void confirmOrder()}>{approvalCount === 0 ? 'Approve preview · 1 of 2' : approvalCount === 1 ? 'Give second approval · 2 of 2' : 'Approvals submitted'} <Check size={15} /></button>
                : <button className="confirm-button" disabled={busy || orderConfirmBusy} onClick={() => void confirmOrder()}>{orderConfirmBusy ? 'Placing order…' : 'Confirm and place order'} <Check size={15} /></button>}
              <div className="preview-expiry">Confirmation expires in 10 minutes. Cart changes require a new preview.</div>
            </div>
          )}
          <div className="composer-wrap">
            <form className="composer" onSubmit={e => { e.preventDefault(); void sendMessage(); }}>
              <textarea value={draft} onChange={e => setDraft(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void sendMessage(); } }} placeholder="Message Genie…" rows={1} disabled={busy} />
              <button type="submit" disabled={busy || !draft.trim()} className="send-button">{busy ? <LoaderCircle size={17} className="spin" /> : <ArrowUp size={18} />}</button>
            </form>
            <div className="composer-foot"><span><ShieldCheck size={12} /> Dietary and allergen checks are applied before cart updates.</span><span>ENTER TO SEND · SHIFT + ENTER FOR NEW LINE</span></div>
          </div>
          </div>
        </section>
        )}

        {mobilePanel && <button type="button" className="mobile-panel-backdrop" aria-label="Close order desk" onClick={() => setMobilePanel(false)} />}
        <aside className={`side-panel ${mobilePanel ? 'mobile-open' : ''}`} aria-label="Order desk">
          <div className="side-head">
            <div><div className="eyebrow">YOUR SESSION</div><h3>Order desk</h3></div>
            <button className="order-desk-close" type="button" aria-label="Close order desk" title="Close order desk" onPointerDown={(event) => { event.preventDefault(); event.stopPropagation(); setMobilePanel(false); }} onClick={(event) => { event.preventDefault(); event.stopPropagation(); setMobilePanel(false); }}><X size={17} /><span>Close</span></button>
          </div>
          <div className="side-tabs">
            <button className={activeTab === 'cart' ? 'active' : ''} onClick={() => setActiveTab('cart')}><ShoppingBag size={15} /> Cart <span>{cart?.itemCount ?? 0}</span></button>
            <button className={activeTab === 'orders' ? 'active' : ''} onClick={() => setActiveTab('orders')}><Clock3 size={15} /> Orders <span>{orders.length}</span></button>
            <button className={activeTab === 'favorites' ? 'active' : ''} onClick={() => setActiveTab('favorites')}><Heart size={14} /> Saved <span>{favoriteRestaurants.length + favoriteDishes.length}</span></button>
          </div>
          {activeTab === 'cart' ? (
            <div className="side-content">
              {cart?.items?.length ? (
                <>
                  <div className="checkout-progress"><span className="checkout-step active"><i>1</i> CART</span><span className="checkout-progress-line"/><span className="checkout-step"><i>2</i> REVIEW</span><span className="checkout-progress-line"/><span className="checkout-step"><i>3</i> CONFIRM</span></div>
                  <div className="cart-restaurant"><span className="restaurant-symbol"><Utensils size={16} /></span><div><strong>{cart.items[0]?.dish?.restaurant?.name ?? 'Selected restaurant'}</strong><small>{cart.itemCount} item{cart.itemCount === 1 ? '' : 's'} · {cart.items.length} dish type{cart.items.length === 1 ? '' : 's'}</small></div><span className="cart-saved-indicator"><Check size={12}/> SAVED</span></div>
                  <div className="cart-items">
                    {cart.items.map(item => <div className="cart-item cart-item-premium" key={item.id}>
                      <div className="cart-item-info"><strong>{item.dish?.name}</strong><small>₹{item.dish?.price} per item</small></div>
                      <div className="quantity"><button aria-label={`Decrease ${item.dish?.name} quantity`} disabled={item.quantity <= 1} onClick={() => void changeCartQuantity(item.id, item.quantity - 1)}><Minus size={12}/></button><span>{item.quantity}</span><button aria-label={`Increase ${item.dish?.name} quantity`} disabled={item.quantity >= 20} onClick={() => void changeCartQuantity(item.id, item.quantity + 1)}><Plus size={12}/></button></div>
                      <strong className="line-price">₹{item.quantity * item.dish?.price}</strong><button className="cart-remove" aria-label={`Remove ${item.dish?.name}`} onClick={() => void changeCartQuantity(item.id, 0)}><X size={13}/></button>
                    </div>)}
                  </div>
                  <div className="cart-delivery-destination"><MapPin size={15}/><div><small>DELIVERING TO</small><strong>{profile?.address || savedAddresses.find((address: any) => address.isDefault)?.addressLine || 'Default address not set'}</strong><span>{profile?.city || savedAddresses.find((address: any) => address.isDefault)?.city || 'Choose a delivery city'}</span></div><button onClick={() => void openProfileEditor()}>Change</button></div>
                  <div className="cart-price-breakdown"><div><span>Items ({cart.itemCount})</span><strong>₹{cart.total}</strong></div><div><span>Delivery fee</span><strong>Calculated at order preview</strong></div><div className="cart-grand-total"><span>Subtotal</span><strong>₹{cart.total}</strong></div></div>
                  <div className="cart-note"><ShieldCheck size={14}/> Items are checked against your saved diet and allergen preferences. Cart changes invalidate previous order previews.</div>
                  <button className="checkout-preview-button" onClick={() => { setActiveView('genie'); void sendMessage('Please validate my current cart, verify the delivery address and prepare a fresh order preview. Do not place the order yet.'); }}><span><strong>Review order</strong><small>Check totals, address and order conditions</small></span><span>Continue <ArrowUp size={15}/></span></button>
                  <button className="cart-clear cart-clear-premium" onClick={() => void clearCart()}>Clear cart</button>
                </>
              ) : <div className="empty-state"><div><ShoppingBag size={24} /></div><strong>Your cart is empty</strong><p>Ask Genie to find a dish that matches your preferences.</p></div>}
            </div>
          ) : activeTab === 'orders' ? (
            <div className="side-content">
              {orders.length ? orders.map(order => <div className="order-card" key={order.id}><div className="order-card-top"><strong>{order.restaurant?.name}</strong><span className={`order-status ${order.status.toLowerCase()}`}>{order.status.replaceAll('_',' ')}</span></div><div className="order-card-meta">₹{order.total} · {order.items?.length ?? 0} item(s)</div><small>{new Date(order.createdAt).toLocaleString()}</small><div className="order-card-actions"><button onClick={() => void openOrderTracking(order.id)}>View tracking <ArrowUp size={12} /></button><button disabled={reorderBusy === order.id} onClick={() => void reorderPreviousOrder(order.id)}>{reorderBusy === order.id ? 'Adding…' : 'Reorder'}</button></div></div>) : <div className="empty-state"><div><Clock3 size={24} /></div><strong>No orders yet</strong><p>Your order history will appear here.</p></div>}
            </div>
          ) : (
            <div className="side-content">
              {favoriteRestaurants.length || favoriteDishes.length ? <><div className="saved-group-title">RESTAURANTS</div>{favoriteRestaurants.map(item => <div className="favorite-row" key={item.id}><div><strong>{item.restaurant.name}</strong><small>{item.restaurant.cuisine} · {item.restaurant.city}</small></div><button onClick={() => void toggleFavoriteRestaurant(item.restaurantId)} disabled={favoriteBusy === item.restaurantId} aria-label="Remove favourite"><Heart size={14} fill="currentColor" /></button></div>)}<div className="saved-group-title">DISHES</div>{favoriteDishes.map(item => <div className="favorite-row" key={item.id}><div><strong>{item.dish.name}</strong><small>{item.dish.restaurant.name} · ₹{item.dish.price}</small></div><button onClick={() => void toggleFavoriteDish(item.dishId)} disabled={favoriteBusy === item.dishId} aria-label="Remove saved dish"><Heart size={14} fill="currentColor" /></button></div>)}</> : <div className="empty-state"><div><Heart size={24} /></div><strong>No saved items</strong><p>Use the heart on a restaurant or dish card to save it here.</p></div>}
            </div>
          )}
          <div className="profile-summary">
            <div className="eyebrow">SAVED PREFERENCES</div>
            <div className="preference-row"><span>Diet</span><strong>{profile?.diet ?? '—'}</strong></div>
            <div className="preference-row"><span>Allergens</span><strong>{profile?.allergens?.length ? profile.allergens.join(', ') : 'None listed'}</strong></div>
            <div className="preference-row"><span>Budget</span><strong>₹{profile?.budget ?? '—'}</strong></div>
            <button className="edit-profile" onClick={() => void openProfileEditor()}>Edit preferences <ArrowUp size={12} /></button>
          </div>
          <div className="side-footer"><span className="status-dot" /> COMMERCE API ONLINE</div>
        </aside>
        <nav className="mobile-bottom-nav" aria-label="Main navigation">
          <button type="button" className={activeView === "home" ? "active" : ""} aria-current={activeView === "home" ? "page" : undefined} onClick={() => { setActiveView("home"); setExplorerOpen(false); setMobilePanel(false); }}><ChefHat size={18}/><span>Home</span></button>
          <button type="button" className={activeView === "explore" ? "active" : ""} aria-current={activeView === "explore" ? "page" : undefined} onClick={() => { setActiveView("explore"); setMobilePanel(false); setExplorerOpen(true); setSelectedRestaurant(null); }}><Search size={18}/><span>Explore</span></button>
          <button type="button" className={activeView === "genie" ? "active" : ""} aria-current={activeView === "genie" ? "page" : undefined} onClick={() => { setActiveView("genie"); setExplorerOpen(false); setMobilePanel(false); }}><MessageSquare size={18}/><span>Genie</span></button>
          <button type="button" className={activeView === "orders" ? "active" : ""} aria-current={activeView === "orders" ? "page" : undefined} onClick={() => { setActiveView("orders"); setExplorerOpen(false); setActiveTab("orders"); setMobilePanel(true); }}><ShoppingBag size={18}/><span>Orders</span><b>{cart?.itemCount ?? 0}</b></button>
        </nav>      </main>

      {trackedOrder && (
        <div className="tracking-backdrop">
          <section className="tracking-modal" role="dialog" aria-modal="true" aria-label="Order tracking">
            <div className="tracking-header"><div><div className="eyebrow">ORDER TRACKING</div><h2>{trackedOrder.restaurant?.name ?? 'Your order'}</h2><p>Order {trackedOrder.id}</p></div><button className="icon-button" onClick={() => setTrackedOrder(null)} aria-label="Close tracking"><X size={18} /></button></div>
            <div className="tracking-summary"><div><span>Order total</span><strong>₹{trackedOrder.total}</strong></div><div><span>Placed</span><strong>{new Date(trackedOrder.createdAt).toLocaleString()}</strong></div><div><span>Delivery address</span><strong>{trackedOrder.deliveryAddress}</strong></div></div>
            <div className="tracking-timeline">
              {['PLACED','ACCEPTED','PREPARING','OUT_FOR_DELIVERY','DELIVERED'].map((status, index) => { const currentIndex = ['PLACED','ACCEPTED','PREPARING','OUT_FOR_DELIVERY','DELIVERED'].indexOf(trackedOrder.status); const complete = trackedOrder.status !== 'CANCELLED' && currentIndex >= index; return <div className={`tracking-step ${complete ? 'complete' : ''} ${trackedOrder.status === status ? 'current' : ''}`} key={status}><span className="tracking-node">{complete ? <Check size={13} /> : index + 1}</span><div><strong>{status.replaceAll('_',' ')}</strong><small>{status === 'PLACED' ? 'Order submitted' : status === 'ACCEPTED' ? 'Restaurant accepted the order' : status === 'PREPARING' ? 'Food preparation' : status === 'OUT_FOR_DELIVERY' ? 'Courier handoff' : 'Order completed'}</small></div></div>; })}
              {trackedOrder.status === 'CANCELLED' && <div className="tracking-cancelled"><X size={15} /> Order cancelled</div>}
            </div>
            {trackingError && <div className="explorer-error">{trackingError}</div>}
            <div className="tracking-disclaimer">This project uses a simulated order lifecycle. Status changes here are demo actions, not live restaurant or courier updates.</div>
            <div className="tracking-actions">
              {['PLACED','ACCEPTED'].includes(trackedOrder.status) && <button className="tracking-cancel" disabled={trackingBusy} onClick={() => void cancelTrackedOrder()}>Cancel order</button>}
              {trackedOrder.status !== 'DELIVERED' && trackedOrder.status !== 'CANCELLED' && <button className="tracking-advance" disabled={trackingBusy} onClick={() => void advanceDemoOrder()}>{trackingBusy ? 'Updating…' : 'Advance demo status'}</button>}
              <button className="outline-button" onClick={() => void openOrderTracking(trackedOrder.id)} disabled={trackingBusy}><RefreshCw size={13} /> Refresh</button>
            </div>
            <div className="tracking-items"><strong>Items</strong>{trackedOrder.items?.map((item: any) => <div key={item.id}><span>{item.quantity} × {item.dishName}</span><span>₹{item.unitPrice * item.quantity}</span></div>)}</div>
          </section>
        </div>
      )}
      {explorerOpen && (
        <div className="explorer-backdrop">
          <section className="explorer-panel" aria-label="Restaurant explorer">
            <div className="explorer-header">
              <div><div className="eyebrow">DISCOVER FOOD</div><h2>{selectedRestaurant ? selectedRestaurant.name : `Restaurants in ${profile?.city ?? ''}`}</h2><p>Challenge dataset listings · recommendations respect your saved profile</p></div>
              <button className="icon-button" onClick={() => { setExplorerOpen(false); setSelectedRestaurant(null); }} aria-label="Close explorer"><X size={18} /></button>
            </div>
            {selectedRestaurant ? (
              <div className="explorer-detail">
                <button className="explorer-back" onClick={() => { setSelectedRestaurant(null); setMenuItems([]); setMenuError(''); }}><ChevronLeft size={15} /> All restaurants</button>
                <div className="restaurant-detail-meta"><span><Star size={14} /> {selectedRestaurant.rating?.toFixed?.(1) ?? selectedRestaurant.rating} / 5</span><span>{selectedRestaurant.cuisine}</span><span>Price band {selectedRestaurant.priceBand}</span><span>{selectedRestaurant.isOpen ? 'Listed open in dataset' : 'Listed closed in dataset'}</span></div>
                <p className="restaurant-description">{selectedRestaurant.description}</p>
                <div className="menu-filter-row">
                  <label>Max price (₹)<input type="number" min="1" placeholder="Any" value={menuMaxPrice} onChange={e => setMenuMaxPrice(e.target.value)} /></label>
                  <label>Max spice<select value={menuMaxSpice} onChange={e => setMenuMaxSpice(e.target.value)}><option value="">Any</option>{[1,2,3,4,5].map(n => <option key={n} value={n}>{n} / 5</option>)}</select></label>
                  <label>Prep time<select value={menuMaxPrep} onChange={e => setMenuMaxPrep(e.target.value)}><option value="">Any</option><option value="15">15 min</option><option value="30">30 min</option><option value="45">45 min</option></select></label>
                  <button className="outline-button" onClick={() => void loadMenu(selectedRestaurant)}><SlidersHorizontal size={14} /> Apply</button>
                </div>
                {menuError && <div className="explorer-error" role="alert"><span>{menuError}</span><button type="button" onClick={() => void loadMenu(selectedRestaurant)} disabled={menuLoading}>Retry</button></div>}
                {menuLoading ? <div className="explorer-empty"><LoaderCircle className="spin" /> Loading menu…</div> : menuItems.length ? (
                  <div className="menu-grid">{menuItems.map(dish => <article className={`menu-card ${dish.eligibleForProfile ? '' : 'menu-blocked'}`} key={dish.id}>
                    <FoodImage value={dish.name} /><div className="menu-card-top"><span className={`diet-tag ${dish.vegType}`}>{dish.vegType === 'veg' ? 'VEG' : dish.vegType === 'egg' ? 'EGG' : 'NON-VEG'}</span><div className="restaurant-card-actions"><span className="menu-rating"><Star size={12} /> {dish.rating}</span><button className={favoriteDishes.some(item => item.dishId === dish.id) ? 'favorite-toggle active' : 'favorite-toggle'} onClick={() => void toggleFavoriteDish(dish.id)} disabled={favoriteBusy === dish.id} aria-label="Save dish"><Heart size={14} fill={favoriteDishes.some(item => item.dishId === dish.id) ? 'currentColor' : 'none'} /></button></div></div>
                    <div className="result-dish-copy"><h3>{dish.name}</h3><div className="result-dish-facts"><span>{dish.jainFriendly ? 'JAIN FRIENDLY' : dish.vegType === 'veg' ? 'VEGETARIAN' : dish.vegType === 'egg' ? 'EGG' : 'NON-VEG'}</span><span>Spice {dish.spiceLevel}/5</span><span>{dish.prepMinutes} min</span></div>
                    {dish.allergens?.length > 0 && <small className="result-allergen-note"><ShieldAlert size={12}/> Contains: {dish.allergens.join(', ')}</small>}</div>
                    <div className="menu-card-bottom"><strong>₹{dish.price}</strong>{dish.eligibleForProfile ? <button className="add-dish-button" disabled={addingDish === dish.id} onClick={() => void addDishToCart(dish.id)}>{addingDish === dish.id ? <LoaderCircle size={14} className="spin" /> : <Plus size={14} />} Add to cart</button> : <span className="blocked-label">Not eligible: {dish.profileExclusion}</span>}</div>
                  </article>)}</div>
                ) : <div className="explorer-empty">No menu items match these filters. Adjust the filters and try again.</div>}
              </div>
            ) : (
              <div className="explorer-content">
                <div className="explorer-filters">
                  <label className="explorer-search"><Search size={16} /><input value={restaurantQuery} onChange={e => setRestaurantQuery(e.target.value)} placeholder="Search restaurant or cuisine" /></label>
                  <label>Cuisine<select value={cuisineFilter} onChange={e => setCuisineFilter(e.target.value)}><option value="">All cuisines</option>{['South Indian','North Indian','Chinese','Italian','Mexican','Thai','Continental','Street Food','Desserts'].map(c => <option key={c} value={c}>{c}</option>)}</select></label>
                  <label>Rating<select value={ratingFilter} onChange={e => setRatingFilter(e.target.value)}><option value="0">Any rating</option><option value="3">3.0+</option><option value="4">4.0+</option><option value="4.5">4.5+</option></select></label>
                  <label>Price band<select value={priceFilter} onChange={e => setPriceFilter(e.target.value)}><option value="">Any band</option><option value="1">Band 1 · Lowest</option><option value="2">Band 2</option><option value="3">Band 3</option><option value="4">Band 4 · Highest</option></select></label>
                  <label>Distance<select value={distanceFilter} onChange={e => setDistanceFilter(e.target.value)}><option value="">Any distance</option><option value="2">Within 2 km</option><option value="5">Within 5 km</option><option value="10">Within 10 km</option></select></label>
                  <label>Delivery ETA<select value={etaFilter} onChange={e => setEtaFilter(e.target.value)}><option value="">Any ETA</option><option value="30">Up to 30 min</option><option value="45">Up to 45 min</option><option value="60">Up to 60 min</option><option value="90">Up to 90 min</option><option value="120">Up to 120 min</option></select></label>
                  <label>Sort by<select value={restaurantSort} onChange={e => setRestaurantSort(e.target.value)}><option value="recommended">Recommended</option><option value="rating">Highest rated</option><option value="price">Lowest price band</option><option value="distance" disabled={profile?.lat == null || profile?.lng == null}>Nearest first</option><option value="name">Name A–Z</option></select></label>
                  <div className="explorer-filter-actions"><button className="outline-button" onClick={() => void loadRestaurants(0)}><SlidersHorizontal size={14} /> Apply filters</button><button className="clear-filters-button" onClick={() => void clearRestaurantFilters()}>Clear all</button></div>
                </div>
                <div className="dataset-notice"><ShieldCheck size={14} /> These are challenge dataset records, not verified live restaurant listings. Opening status is dataset-provided.</div>
                {restaurantError && <div className="explorer-error" role="alert"><span>{restaurantError}</span><button type="button" onClick={() => void loadRestaurants(restaurantOffset)} disabled={restaurantLoading}>Retry</button></div>}
                {restaurantLoading ? <div className="explorer-empty"><LoaderCircle className="spin" /> Finding restaurants…</div> : (
                  <>
                  <div className="explorer-results-bar"><span><strong>{visibleRestaurants.length}</strong> {visibleRestaurants.length === 1 ? 'restaurant' : 'restaurants'} found</span><span>{restaurantSort === 'rating' ? 'Sorted by rating' : restaurantSort === 'price' ? 'Sorted by price band' : restaurantSort === 'distance' ? 'Sorted by distance' : restaurantSort === 'name' ? 'Sorted alphabetically' : 'Recommended order'}</span></div>
                  <div className="restaurant-grid">{visibleRestaurants.map((restaurant, index) => <article className="restaurant-card" key={restaurant.id}>
                    <FoodImage value={restaurant.cuisine} kind="cuisine" variant={index} /><div className="restaurant-card-top"><span className="restaurant-symbol"><Utensils size={17} /></span><div className="restaurant-card-actions"><span className="rating-pill"><Star size={13} /> {restaurant.rating}</span><button className={favoriteRestaurants.some(item => item.restaurantId === restaurant.id) ? 'favorite-toggle active' : 'favorite-toggle'} onClick={() => void toggleFavoriteRestaurant(restaurant.id)} disabled={favoriteBusy === restaurant.id} aria-label="Toggle favourite"><Heart size={15} fill={favoriteRestaurants.some(item => item.restaurantId === restaurant.id) ? 'currentColor' : 'none'} /></button></div></div>
                    <div className="result-card-copy">
                      <div className="result-card-title-row"><h3>{restaurant.name}</h3><span className="result-price-band">Band {restaurant.priceBand}</span></div>
                      <p>{restaurant.cuisine}{restaurant.city ? ` · ${restaurant.city}` : ''}</p>
                      <div className="result-card-facts">
                        <span className={restaurant.isOpen ? 'result-status listed-open' : 'result-status listed-closed'}><i />{restaurant.isOpen ? 'Listed open' : 'Listed closed'}</span>
                        {restaurant.distanceKm != null && <span><MapPin size={12}/>{Number(restaurant.distanceKm).toFixed(1)} km</span>}
                      </div>
                    </div>
                    <button className="restaurant-menu-button" onClick={() => void loadMenu(restaurant)}>Explore menu <ArrowUp size={13} /></button>
                  </article>)}</div>
                  {restaurantTotal > 50 && <div className="restaurant-pagination" aria-label="Restaurant result pages">
                    <span>Showing {restaurantOffset + 1}–{Math.min(restaurantOffset + restaurants.length, restaurantTotal)} of {restaurantTotal}</span>
                    <div>
                      <button type="button" className="outline-button" disabled={restaurantOffset === 0 || restaurantLoading} onClick={() => void loadRestaurants(Math.max(0, restaurantOffset - 50))}>Previous</button>
                      <button type="button" className="outline-button" disabled={restaurantOffset + 50 >= restaurantTotal || restaurantLoading} onClick={() => void loadRestaurants(restaurantOffset + 50)}>Next</button>
                    </div>
                  </div>}
                  </>
                )}
                {!restaurantLoading && !restaurantError && visibleRestaurants.length === 0 && <div className="explorer-empty"><div className="explorer-empty-icon"><Search size={20} /></div><strong>No restaurants match these filters</strong><p>Try a broader cuisine, rating or delivery range, or clear the filters to see all dataset listings.</p><button className="outline-button" onClick={() => void clearRestaurantFilters()}>Clear filters</button></div>}
              </div>
            )}
            <div className="explorer-footer"><span>{selectedRestaurant ? `${menuItems.length} menu items loaded` : `${restaurants.length} restaurants loaded`}</span><span>Diet: {profile?.diet} · Allergens: {profile?.allergens?.length ? profile.allergens.join(', ') : 'none listed'}</span></div>
          </section>
        </div>
      )}
      {profileOpen && profileDraft && (
        <div className="modal-backdrop" onClick={() => setProfileOpen(false)}>
          <div className="profile-modal" onClick={e => e.stopPropagation()}>
            <div className="modal-head"><div><div className="eyebrow">YOUR ACCOUNT</div><h3>Food preferences</h3></div><button className="icon-button" onClick={() => setProfileOpen(false)}><X size={18} /></button></div>
            <label>City<select value={profileDraft.city} onChange={e => { setProfileDraft({ ...profileDraft, city: e.target.value, address: '', lat: null, lng: null }); invalidateOrderPreview(); }}>{['Bengaluru','Mumbai','Delhi','Hyderabad','Chennai','Pune'].map(city => <option key={city}>{city}</option>)}</select></label>
            <label>Diet<select value={profileDraft.diet} onChange={e => setProfileDraft({ ...profileDraft, diet: e.target.value })}><option value="veg">Vegetarian</option><option value="jain">Jain</option><option value="eggetarian">Eggetarian</option><option value="nonveg">Non-vegetarian</option></select></label>
            <label>Allergens <input value={profileDraft.allergens.join(', ')} onChange={e => setProfileDraft({ ...profileDraft, allergens: e.target.value.split(',').map(x => x.trim()).filter(Boolean) })} placeholder="Peanut, dairy, shellfish" /></label>
            <label>Default budget (₹) <input type="number" min="1" max="100000" value={profileDraft.budget} onChange={e => setProfileDraft({ ...profileDraft, budget: Number(e.target.value) })} /></label>
            <label>Fallback delivery address <input value={profileDraft.address ?? ''} onChange={e => setProfileDraft({ ...profileDraft, address: e.target.value })} placeholder="House, street, area, city" /></label>
            <div className="address-book-section">
              <div className="address-book-heading"><div><strong>Saved delivery addresses</strong><span>{savedAddresses.length} saved</span></div><button type="button" className="address-add-toggle" onClick={() => { setAddressFormOpen(value => !value); setEditingAddressId(null); }}>{addressFormOpen ? "Close form" : "+ Add address"}</button></div>
              {savedAddresses.length ? <div className="saved-address-list">{savedAddresses.map(address => <div className="saved-address-card" key={address.id}>
                <div className="saved-address-content">
                  <strong>{address.label}</strong>{address.isDefault && <span className="default-address-tag">DEFAULT</span>}
                  <p>{address.addressLine}</p>
                  <small>{address.city}{address.recipient ? ` · ${address.recipient}` : ''}{address.phone ? ` · ${address.phone}` : ''}</small>
                  {editingAddressId === address.id && <div className="address-edit-grid address-add-grid">
                    <label>Label<input value={editAddressDraft.label} onChange={e => setEditAddressDraft({...editAddressDraft,label:e.target.value})} /></label>
                    <label>Recipient<input value={editAddressDraft.recipient} onChange={e => setEditAddressDraft({...editAddressDraft,recipient:e.target.value})} placeholder="Name (optional)" /></label>
                    <label>Phone<input value={editAddressDraft.phone} onChange={e => setEditAddressDraft({...editAddressDraft,phone:e.target.value})} placeholder="Phone (optional)" /></label>
                    <label>City<select value={editAddressDraft.city} onChange={e => setEditAddressDraft({...editAddressDraft,city:e.target.value})}>{['Bengaluru','Mumbai','Delhi','Hyderabad','Chennai','Pune'].map(city => <option key={city}>{city}</option>)}</select></label>
                    <label className="address-line-field">Full address<textarea rows={2} value={editAddressDraft.addressLine} onChange={e => setEditAddressDraft({...editAddressDraft,addressLine:e.target.value})} /></label>
                    <div className="address-edit-actions">
                      <button type="button" className="outline-button" disabled={addressBusy} onClick={() => setEditingAddressId(null)}>Cancel</button>
                      <button type="button" className="primary-button" disabled={addressBusy || !editAddressDraft.label.trim() || editAddressDraft.addressLine.trim().length < 5} onClick={() => void saveEditedAddress()}>{addressBusy ? 'Saving…' : 'Save changes'}</button>
                    </div>
                  </div>}
                </div>
                <div className="saved-address-actions">
                  <button disabled={addressBusy} onClick={() => editingAddressId === address.id ? setEditingAddressId(null) : beginEditSavedAddress(address)}>{editingAddressId === address.id ? 'Close edit' : 'Edit'}</button>
                  {!address.isDefault && <button disabled={addressBusy} onClick={() => void makeAddressDefault(address.id)}>Make default</button>}
                  <button className="address-delete" disabled={addressBusy} onClick={() => void deleteSavedAddress(address.id)} aria-label="Delete address"><X size={13}/></button>
                </div>
              </div>)}</div> : <p className="address-empty">No saved addresses yet. Add one below.</p>}
              {addressFormOpen && <div className="address-add-form"><div className="address-add-grid">
                <label>Label<input value={addressDraft.label} onChange={e => setAddressDraft({...addressDraft,label:e.target.value})} placeholder="Home / Work" /></label>
                <label>Recipient<input value={addressDraft.recipient} onChange={e => setAddressDraft({...addressDraft,recipient:e.target.value})} placeholder="Name (optional)" /></label>
                <label>Phone<input value={addressDraft.phone} onChange={e => setAddressDraft({...addressDraft,phone:e.target.value})} placeholder="Phone (optional)" /></label>
                <label>City<select value={addressDraft.city} onChange={e => setAddressDraft({...addressDraft,city:e.target.value})}>{['Bengaluru','Mumbai','Delhi','Hyderabad','Chennai','Pune'].map(city => <option key={city}>{city}</option>)}</select></label>
                <label className="address-line-field">Full address<textarea rows={2} value={addressDraft.addressLine} onChange={e => setAddressDraft({...addressDraft,addressLine:e.target.value})} placeholder="House, street, area, landmark, PIN code" /></label>
                <label className="address-default-check"><input type="checkbox" checked={addressDraft.isDefault} onChange={e => setAddressDraft({...addressDraft,isDefault:e.target.checked})} /> Set as default</label>
              </div>
              {addressError && <p className="address-error">{addressError}</p>}
              <button className="primary-button address-save-button" disabled={addressBusy || !addressDraft.label.trim() || addressDraft.addressLine.trim().length < 5} onClick={() => void addSavedAddress()}>{addressBusy ? 'Saving…' : 'Save address'}</button></div>}
            </div>
            <button className="outline-button location-button" type="button" onClick={useCurrentLocation} disabled={locating}><MapPin size={14} /> {locating ? 'Getting location…' : 'Use my current location'}</button>
            {locationStatus && <p className="location-status" role="status">{locationStatus}</p>}
            <div className="coordinate-grid"><label>Latitude<input type="number" step="any" value={profileDraft.lat ?? ''} onChange={e => setProfileDraft({ ...profileDraft, lat: e.target.value === '' ? null : Number(e.target.value) })} /></label><label>Longitude<input type="number" step="any" value={profileDraft.lng ?? ''} onChange={e => setProfileDraft({ ...profileDraft, lng: e.target.value === '' ? null : Number(e.target.value) })} /></label></div>
            {profileError && <p className="address-error" role="alert">{profileError}</p>}
            <div className="modal-actions"><button className="outline-button" onClick={() => setProfileOpen(false)}>Cancel</button><button className="primary-button" onClick={saveProfile}>Save preferences <Check size={15} /></button></div>
          </div>
        </div>
      )}
    </div>
  );
}
