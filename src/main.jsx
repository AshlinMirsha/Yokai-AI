import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import ConnectedAuth from './Auth';
import { supabase } from './lib/supabase';
import { extractDocxText } from './lib/docx';

const nav = [
  ['dashboard', '+ New Chat'],
  ['documents', '▧ My Documents'],
  ['jobs', '◷ Recent Chats'],
  ['templates', '▣ Templates'],
  ['prompts', '☆ Saved Prompts'],
  ['settings', '⚙ Settings']
];

const scrollTo = id => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });

/* Transparent Vector Cat Logo Badge */
function CatLogoIcon({ className = 'h-9 w-9' }) {
  return (
    <svg className={className} viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M 22 42 L 10 18 L 38 28 Z" fill="#9d7cfd" stroke="#2e2a42" strokeWidth="4" strokeLinejoin="round" />
      <path d="M 78 42 L 90 18 L 62 28 Z" fill="#9d7cfd" stroke="#2e2a42" strokeWidth="4" strokeLinejoin="round" />
      <path d="M 23 38 L 16 23 L 34 30 Z" fill="#f472b6" />
      <path d="M 77 38 L 84 23 L 66 30 Z" fill="#f472b6" />
      <ellipse cx="50" cy="56" rx="42" ry="34" fill="#a78bfa" stroke="#2e2a42" strokeWidth="4" />
      <ellipse cx="36" cy="50" rx="4.5" ry="6" fill="#2e2a42" />
      <ellipse cx="64" cy="50" rx="4.5" ry="6" fill="#2e2a42" />
      <circle cx="34.5" cy="48.5" r="1.5" fill="#ffffff" />
      <circle cx="62.5" cy="48.5" r="1.5" fill="#ffffff" />
      <polygon points="50,58 46,55 54,55" fill="#f472b6" />
      <path d="M 44 62 Q 50 67 50 62 Q 50 67 56 62" stroke="#2e2a42" strokeWidth="3.5" strokeLinecap="round" fill="none" />
      <circle cx="27" cy="58" r="5" fill="#f472b6" opacity="0.6" />
      <circle cx="73" cy="58" r="5" fill="#f472b6" opacity="0.6" />
    </svg>
  );
}

function Mascot({ small = false, className = '' }) {
  return (
    <div className={`relative inline-flex items-center justify-center shrink-0 rounded-2xl bg-violet-200/80 p-1 border border-violet-400 shadow-sm ${small ? 'h-9 w-9' : 'h-12 w-12'} ${className}`}>
      <CatLogoIcon className="h-full w-full" />
    </div>
  );
}

function Glass({ children, className = '' }) {
  return <section className={`glass ${className}`}>{children}</section>;
}

function Button({ children, secondary = false, onClick, className = '' }) {
  return (
    <button
      onClick={onClick}
      className={`${
        secondary
          ? 'rounded-full border border-slate-300 bg-white/90 px-5 py-2.5 font-hand text-base font-bold text-slate-700 shadow-sm hover:bg-white transition-all cursor-pointer'
          : 'rounded-full bg-gradient-to-r from-violet-600 to-indigo-600 px-6 py-2.5 font-hand text-base font-bold text-white shadow-md shadow-violet-500/25 hover:from-violet-700 hover:to-indigo-700 transition-all cursor-pointer'
      } ${className}`}
    >
      {children}
    </button>
  );
}

function Landing({ go }) {
  return (
    <div className="cozy-auth-container landing-shell min-h-screen px-6 py-6 overflow-hidden relative">
      
      {/* Top Left Pinned Sticky Note Doodle */}
      <div className="absolute top-10 left-10 z-20 hidden lg:block -rotate-6">
        <div className="w-16 h-4 bg-amber-200/70 border border-amber-300/60 absolute -top-2 left-6 rotate-[3deg] opacity-80" />
        <div className="rounded-2xl border border-amber-300/90 bg-[#fffbeb] p-3.5 shadow-md font-hand text-base font-bold text-amber-900 text-center leading-tight">
          Better<br />documents<br />Brighter<br />future ♡
        </div>
      </div>

      {/* Top Right Window Pinned Sticky Note Doodle */}
      <div className="absolute top-12 right-12 z-20 hidden lg:block rotate-6">
        <div className="w-16 h-4 bg-amber-200/70 border border-amber-300/60 absolute -top-2 left-6 rotate-[-4deg] opacity-80" />
        <div className="rounded-2xl border border-amber-300/90 bg-[#fffbeb] p-3.5 shadow-md font-hand text-base font-bold text-amber-900 text-center leading-tight">
          Small<br />steps<br />Big<br />dreams ♡
        </div>
      </div>

      {/* Floating Translucent Capsule Top Navigation Bar */}
      <header className="sticky top-4 z-30 mx-auto max-w-5xl rounded-full border border-white/80 bg-white/70 backdrop-blur-md px-6 py-2.5 shadow-sm flex items-center justify-between">
        {/* Brand Logo */}
        <div className="flex items-center gap-2.5">
          <Mascot small />
          <strong className="font-hand text-3xl font-bold text-slate-900">
            Yokai <em className="not-italic text-violet-600">AI</em>
          </strong>
        </div>

        {/* Center Nav Links */}
        <nav className="hidden items-center gap-7 font-hand text-lg font-bold text-slate-700 md:flex">
          <button onClick={() => scrollTo('how')} className="flex items-center gap-1.5 hover:text-violet-600 transition-colors">
            <span className="text-violet-500">✧</span> How it works
          </button>
          <button onClick={() => scrollTo('showcase')} className="flex items-center gap-1.5 hover:text-violet-600 transition-colors">
            <span className="text-violet-500">📄</span> Showcase
          </button>
          <button onClick={() => scrollTo('plans')} className="flex items-center gap-1.5 hover:text-violet-600 transition-colors">
            <span className="text-amber-500">👑</span> Plans
          </button>
        </nav>

        {/* Action Buttons */}
        <div className="flex items-center gap-3">
          <button
            onClick={() => go('auth', 'signin')}
            className="rounded-full border border-slate-300 bg-white/80 px-4 py-1.5 font-hand text-base font-bold text-slate-700 hover:bg-white transition-all cursor-pointer"
          >
            Sign In
          </button>
          <Button onClick={() => go('auth', 'signup')} className="px-5 py-1.5 text-base">
            ✨ Get started
          </Button>
        </div>
      </header>

      <main>
        {/* Hero Section */}
        <section className="mx-auto grid min-h-[calc(100vh-100px)] max-w-6xl items-center gap-10 py-12 lg:grid-cols-2 z-10 relative">
          
          {/* Left Column Text & Pitch */}
          <div className="reveal-up relative">
            <p className="eyebrow font-hand text-base font-bold tracking-wider text-violet-600 uppercase mb-2">
              YOUR DOCUMENT ASSISTANT
            </p>

            <h1 className="font-hand text-6xl sm:text-7xl font-normal leading-[0.95] text-slate-900">
              Your documents.<br />
              <span className="text-violet-600 font-bold relative inline-block">
              Understood by AI.✨
                <svg className="absolute -bottom-2 left-0 w-full h-3 text-violet-400 opacity-70" viewBox="0 0 100 20" preserveAspectRatio="none">
                  <path d="M 0 10 Q 50 18 100 10" stroke="currentColor" strokeWidth="4" fill="none" strokeLinecap="round" />
                </svg>
              </span>
            </h1>

            <p className="mt-6 max-w-lg font-hand text-2xl leading-relaxed text-slate-600">
              Upload a Word document, choose an AI provider, and ask questions grounded in its extracted text.
            </p>

            {/* Buttons Row */}
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Button onClick={() => go('auth', 'signup')} className="px-7 py-3 text-lg font-bold">
                ✨ Start Creating →
              </Button>

              <button
                onClick={() => scrollTo('how')}
                className="rounded-full border border-slate-300 bg-white/90 px-6 py-3 font-hand text-lg font-bold text-slate-700 shadow-sm hover:bg-white transition-all flex items-center gap-2 cursor-pointer"
              >
                <span>📄</span> See How It Works
              </button>
            </div>

            {/* Below Button Arrow Doodle */}
            <div className="mt-6 flex items-center gap-2 font-hand text-lg font-bold text-violet-600 rotate-[-1deg] ml-4">
              <span>⤶</span>
              <span>Your document stays in your private workspace. ♡</span>
            </div>
          </div>

          {/* Right Column Interactive App Workstation Window */}
          <div className="relative">
            {/* Top Right Doodle Note Pointer */}
            <div className="absolute -top-7 right-8 z-20 font-hand text-base font-bold text-violet-700 rotate-3 flex items-center gap-1">
              <span>Almost there! ♡</span>
              <span>⤦</span>
            </div>

            <div className="rounded-[28px] border border-white/90 bg-white/90 p-6 shadow-2xl backdrop-blur-md relative">
              {/* Window Header Dots */}
              <div className="flex items-center gap-2 mb-4">
                <span className="h-3 w-3 rounded-full bg-slate-300 inline-block" />
                <span className="h-3 w-3 rounded-full bg-slate-300 inline-block" />
                <span className="h-3 w-3 rounded-full bg-slate-300 inline-block" />
              </div>

              {/* Status Header */}
              <div className="flex items-center gap-3 mb-5">
                <Mascot small />
                <div>
                  <b className="font-hand text-2xl font-bold text-slate-900">Your AI workspace ✨</b>
                  <small className="block font-hand text-base text-slate-500">Ask questions with document context.</small>
                </div>
              </div>

              {/* File Card Container */}
              <div className="rounded-2xl border border-slate-200 bg-violet-50/60 p-4 mb-5 flex items-center justify-between gap-3 shadow-sm">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-9 rounded-lg bg-blue-600 text-white font-bold grid place-items-center text-xs shadow-sm">
                    DOCX
                  </div>
                  <div>
                    <strong className="block font-hand text-lg text-slate-900">Your DOCX document</strong>
                    <small className="font-hand text-sm text-slate-500">Private upload · extracted text</small>
                  </div>
                </div>

                <div className="flex items-center gap-2 rounded-full border border-violet-300 bg-white px-3 py-1 text-xs font-bold text-violet-700 shadow-sm">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  <span>Ready for questions</span>
                </div>
              </div>

              {/* Progress Steps Timeline */}
              <div className="grid grid-cols-3 gap-2 text-center my-6 py-2 border-t border-b border-slate-200/80">
                <div>
                  <div className="mx-auto h-6 w-6 rounded-full bg-violet-600 text-white font-bold text-xs grid place-items-center mb-1 animate-pulse">
                    🟣
                  </div>
                  <span className="font-hand text-xs font-bold text-violet-700 block leading-tight">Choose an AI model</span>
                </div>

                <div>
                  <div className="mx-auto h-6 w-6 rounded-full border border-slate-300 bg-slate-100 text-slate-400 font-bold text-xs grid place-items-center mb-1">
                    ?
                  </div>
                  <span className="font-hand text-xs font-semibold text-slate-500 block leading-tight">Ask a question</span>
                </div>

                <div>
                  <div className="mx-auto h-6 w-6 rounded-full border border-slate-300 bg-slate-100 text-slate-400 font-bold text-xs grid place-items-center mb-1">
                    ✓
                  </div>
                  <span className="font-hand text-xs font-semibold text-slate-500 block leading-tight">Save chat history</span>
                </div>
              </div>

              {/* Success Banner */}
              <div className="rounded-2xl border border-emerald-300 bg-emerald-50/90 p-3 text-center font-hand text-base font-bold text-emerald-800 shadow-sm flex items-center justify-center gap-2">
                <span className="h-5 w-5 rounded-full bg-emerald-500 text-white grid place-items-center text-xs">✓</span>
                <span>AI provider credentials stay on the server ♡ ✨</span>
              </div>
            </div>
          </div>

        </section>

        {/* Bottom Right Desk Checklist Note Doodle */}
        <div className="absolute bottom-6 right-10 z-20 hidden xl:block rotate-[-3deg]">
          <div className="rounded-2xl border border-slate-200 bg-white/95 p-4 shadow-md font-hand text-base font-bold text-slate-800 space-y-1.5">
            <div className="flex items-center gap-2 text-emerald-700">✓ Upload privately</div>
            <div className="flex items-center gap-2 text-violet-700">✓ Ask AI</div>
            <div className="flex items-center gap-2 text-indigo-700">✓ Keep your chat ♡</div>
          </div>
        </div>

        {/* How It Works Section */}
        <section id="how" className="landing-section mx-auto max-w-6xl py-16">
          <p className="eyebrow text-center font-hand text-lg text-violet-600">YOUR DOCUMENT KNOWLEDGE, READY TO ASK</p>
          <h2 className="mx-auto max-w-2xl text-center font-hand text-5xl font-normal text-slate-900">
            A calmer way to understand document work
          </h2>
          <div className="mt-10 grid gap-6 md:grid-cols-3">
            {['Upload your DOCX', 'Ask with document context', 'Review your saved answer'].map((x, i) => (
              <Glass className="p-6 rounded-2xl" key={x}>
                <b className="step-number">{i + 1}</b>
                <h3 className="mt-5 font-hand text-3xl font-normal text-slate-900">{x}</h3>
                <p className="font-hand text-lg leading-relaxed text-slate-600 mt-2">
                  Yokai extracts document text, sends relevant context to your selected provider, and saves successful answers to your account.
                </p>
              </Glass>
            ))}
          </div>
        </section>

        {/* Showcase Section */}
        <section id="showcase" className="landing-section mx-auto grid max-w-6xl items-center gap-8 py-16 lg:grid-cols-[.9fr_1.1fr]">
          <div>
            <p className="eyebrow font-hand text-lg text-violet-600">PRIVATE AI WORKSPACE</p>
            <h2 className="font-hand text-5xl font-normal text-slate-900">Your documents and conversations in one place</h2>
            <p className="mt-4 font-hand text-xl leading-relaxed text-slate-600">
              Upload DOCX files to private storage, select an available provider model, and return to saved conversations whenever you need them.
            </p>
          </div>
          <Glass className="p-6 rounded-2xl">
            <div className="grid gap-4 sm:grid-cols-2">
              {['Private document storage', 'Configured model selection', 'Persistent chat history'].map((item, index) => <div className="rounded-2xl border border-slate-200 bg-white/70 p-5" key={item}><b className="font-hand text-4xl font-bold text-slate-900">0{index + 1}</b><small className="block font-hand text-base text-slate-500">{item}</small></div>)}
            </div>
          </Glass>
        </section>

        {/* Plans Section */}
        <section id="plans" className="landing-section mx-auto max-w-6xl pb-20 pt-16">
          <Glass className="p-10 text-center rounded-3xl relative overflow-hidden">
            <div className="flex justify-center mb-3">
              <Mascot />
            </div>
            <h2 className="mt-3 font-hand text-5xl font-normal text-slate-900">
              Ready when your document is.
            </h2>
            <p className="mx-auto mt-3 max-w-xl font-hand text-xl text-slate-600">
              Upload a document and ask a model to explain, summarize, or find details in its text. ♡
            </p>
            <div className="mt-8 flex justify-center">
              <Button onClick={() => go('auth', 'signup')} className="px-8 py-3 text-xl font-bold">
                Open Yokai AI ✨
              </Button>
            </div>
          </Glass>
        </section>

      </main>
    </div>
  );
}

function Sidebar({ page, setPage, onLogout, user }) {
  const displayName = user?.user_metadata?.full_name || user?.email?.split('@')[0] || 'Account';
  const initials = displayName.split(/\s+/).map(part => part[0]).join('').slice(0, 2).toUpperCase();
  return (
    <aside className="sidebar glass rounded-[28px] p-5 flex flex-col justify-between min-h-[calc(100vh-40px)]">
      <div>
        <div className="mb-7 flex items-center gap-3 px-2">
          <Mascot />
          <div>
            <strong className="font-hand text-3xl font-bold text-slate-900">Yokai <em className="not-italic text-violet-600">AI</em></strong>
            <small className="block font-hand text-xs text-slate-500">Your Document Assistant</small>
          </div>
        </div>

        <nav className="space-y-1.5">
          {nav.map(([id, label]) => (
            <button
              key={id}
              onClick={() => setPage(id)}
              className={`nav w-full font-hand text-lg font-bold rounded-xl px-4 py-2.5 text-left border transition-all ${
                page === id
                  ? 'bg-violet-200/80 border-violet-400 text-violet-950 font-semibold'
                  : 'border-transparent text-slate-600 hover:bg-white/50 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </nav>
      </div>

      <div className="space-y-4">
        <div className="rounded-2xl border border-amber-300/80 bg-amber-100/60 p-4 shadow-sm">
          <p className="m-0 font-hand text-sm font-bold text-amber-900">Private workspace</p>
          <small className="block font-hand text-sm text-slate-600">Documents and chats use your Supabase account.</small>
        </div>

        <button onClick={() => setPage('profile')} className="w-full flex items-center gap-3 border-t border-slate-200 pt-4 text-left">
          <span className="avatar border border-slate-200">{initials}</span>
          <span className="truncate">
            <b className="block font-hand text-base font-bold text-slate-900 truncate">{displayName}</b>
            <small className="font-hand text-xs text-slate-500 truncate block">{user?.email}</small>
          </span>
        </button>

        <button onClick={onLogout} className="w-full font-hand text-base font-bold text-red-600 hover:underline text-left pt-1">
          ← Sign out
        </button>
      </div>
    </aside>
  );
}

function Rail() {
  return (
    <div className="space-y-4">
      <Glass className="p-5 rounded-2xl">
        <h3 className="section-heading font-hand text-2xl font-bold">Document assistant ✨</h3>
        {['Upload a DOCX', 'Extract its text', 'Choose a real model', 'Ask a grounded question'].map((x, i) => (
          <div className="workflow-step flex items-center gap-3 my-2.5" key={x}>
            <b className="step-number">{i + 1}</b>
            <span>
              <strong className="font-hand text-lg font-normal text-slate-900">{x}</strong>
              <small className="block font-hand text-xs text-slate-500">Private to your signed-in account.</small>
            </span>
          </div>
        ))}
      </Glass>

      <Glass className="p-5 rounded-2xl">
        <h3 className="section-heading font-hand text-2xl font-bold">Current scope</h3>
        <p className="font-hand text-base leading-relaxed text-slate-700">Yokai can answer questions and create a separate completed DOCX by changing paragraph text. Original images, tables, headers, footers, and other package parts stay in the copied file; edited text follows the paragraph’s first run style. Editing is limited to documents under 18,000 characters.</p>
      </Glass>
    </div>
  );
}

function Dashboard({ user }) {
  const [documents, setDocuments] = useState([]);
  const [providers, setProviders] = useState([]);
  const [provider, setProvider] = useState('');
  const [selectedDocument, setSelectedDocument] = useState('');
  const [prompt, setPrompt] = useState('');
  const [answer, setAnswer] = useState('');
  const [generatedDocument, setGeneratedDocument] = useState(null);
  const [conversationId, setConversationId] = useState('');
  const [busy, setBusy] = useState(false);
  const [probing, setProbing] = useState(false);
  const [notice, setNotice] = useState('');
  const [noticeKind, setNoticeKind] = useState('info');

  useEffect(() => {
    let active = true;
    fetch('/api/models').then(async response => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not load AI models.');
      if (active) {
        setProviders(data.providers || []);
        setProvider(current => current || data.providers?.[0]?.id || '');
      }
    }).catch(error => {
      if (active) { setNotice(error.message); setNoticeKind('error'); }
    });
    return () => { active = false; };
  }, []);

  const loadDocuments = async () => {
    if (!supabase || !user) return;
    const { data, error } = await supabase.from('documents')
      .select('id,filename,byte_size,created_at').order('created_at', { ascending: false }).limit(50);
    if (error) { setNotice(`Could not load your documents: ${error.message}`); setNoticeKind('error'); return; }
    setDocuments(data || []);
  };

  useEffect(() => { loadDocuments(); }, [user?.id]);

  useEffect(() => {
    const savedPrompt = sessionStorage.getItem('yokai.prompt');
    if (savedPrompt) { setPrompt(savedPrompt); sessionStorage.removeItem('yokai.prompt'); }
    const nextDocument = sessionStorage.getItem('yokai.documentId');
    if (nextDocument) { setSelectedDocument(nextDocument); sessionStorage.removeItem('yokai.documentId'); }
    const nextConversation = sessionStorage.getItem('yokai.conversationId');
    if (!nextConversation || !supabase) return;
    sessionStorage.removeItem('yokai.conversationId');
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      const response = await fetch('/api/conversations', { headers: { Authorization: `Bearer ${session?.access_token || ''}` } });
      const data = await response.json();
      const item = data.conversations?.find(conversation => conversation.id === nextConversation);
      if (!response.ok || !item) return;
      setConversationId(item.id);
      const userMessage = [...(item.chat_messages || [])].reverse().find(message => message.role === 'user');
      const assistantMessage = [...(item.chat_messages || [])].reverse().find(message => message.role === 'assistant');
      if (userMessage) setPrompt(userMessage.content);
      if (assistantMessage) setAnswer(assistantMessage.content);
    }).catch(() => {});
  }, []);

  const checkProvider = async () => {
    if (!supabase || !provider) return;
    setProbing(true); setNotice(`Checking ${providers.find(item => item.id === provider)?.label || provider} with a live request…`); setNoticeKind('info');
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const response = await fetch('/api/models', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` },
        body: JSON.stringify({ provider }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Provider check failed.');
      setNotice(`${providers.find(item => item.id === data.id)?.label || data.id} responded successfully with ${data.model}.`); setNoticeKind('success');
    } catch (error) {
      setNotice(error.message || 'Provider check failed.'); setNoticeKind('error');
    } finally { setProbing(false); }
  };

  const uploadDocument = async event => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!supabase || !user) { setNotice('Connect Supabase and sign in before uploading documents.'); setNoticeKind('error'); return; }
    if (!file.name.toLowerCase().endsWith('.docx') || file.size > 50 * 1024 * 1024) {
      setNotice('Choose a DOCX file smaller than 50 MB.'); setNoticeKind('error'); return;
    }
    setBusy(true); setNotice('Reading and securely uploading your document…'); setNoticeKind('info');
    try {
      const extractedText = await extractDocxText(file);
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-180);
      const path = `${user.id}/${crypto.randomUUID()}_${safeName}`;
      const { error: uploadError } = await supabase.storage.from('documents').upload(path, file, {
        contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', upsert: false,
      });
      if (uploadError) throw new Error(`File storage failed: ${uploadError.message}`);
      const { data, error } = await supabase.from('documents').insert({
        user_id: user.id, filename: file.name, storage_path: path, extracted_text: extractedText, byte_size: file.size,
      }).select('id,filename,byte_size,created_at').single();
      if (error) {
        await supabase.storage.from('documents').remove([path]);
        throw new Error(`Document record failed: ${error.message}`);
      }
      setDocuments(current => [data, ...current]); setSelectedDocument(data.id);
      setNotice(`Uploaded ${data.filename}. Its extracted text is ready for document-grounded questions.`); setNoticeKind('success');
    } catch (error) {
      setNotice(error.message || 'Document upload failed.'); setNoticeKind('error');
    } finally { setBusy(false); }
  };

  const ask = async (question = prompt, replacePrompt = false) => {
    if (!question.trim()) { setNotice('Enter an instruction or question first.'); setNoticeKind('error'); return; }
    if (!provider) { setNotice('No AI provider is configured on the server.'); setNoticeKind('error'); return; }
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) { setNotice('Your session expired. Sign in again.'); setNoticeKind('error'); return; }
    setBusy(true); setNotice(''); setAnswer(''); setGeneratedDocument(null);
    try {
      const editingInstruction = /^(?:(?:please|hey yokai)[, ]+|(?:can|could|would) you\s+(?:please\s+)?)(?:complete|fill|proofread|correct|fix|rewrite|improve|expand|edit|modify)\b/i.test(question.trim()) ||
        /\b(?:complete the (?:whole |entire )?(?:document|file|assignment|report)|fill (?:in )?(?:all )?(?:missing|unanswered|empty)|correct (?:the )?grammar|proofread (?:the )?(?:document|file)|rewrite (?:the )?(?:introduction|conclusion|document)|complete (?:the )?(?:introduction|conclusion|section)|improve (?:the )?(?:document|report)|expand (?:the )?(?:paragraph|section))\b/i.test(question);
      if (selectedDocument && editingInstruction && !replacePrompt) {
        const response = await fetch('/api/document-edit', {
          method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
          body: JSON.stringify({ documentId: selectedDocument, instruction: question, provider }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || 'Document editing failed.');
        const { data: savedDocument, error: savedDocumentError } = await supabase.from('documents')
          .select('storage_path').eq('id', data.document.id).single();
        if (savedDocumentError) throw new Error('The completed file was saved, but its download link could not be prepared.');
        const { data: signed, error: signedError } = await supabase.storage.from('documents')
          .createSignedUrl(savedDocument.storage_path, 300, { download: data.document.filename });
        if (signedError) throw new Error('The completed file was saved, but its secure download link could not be created.');
        setDocuments(current => [data.document, ...current]);
        setGeneratedDocument({ url: signed.signedUrl, filename: data.document.filename });
        setAnswer(`Applied ${data.editCount} text change${data.editCount === 1 ? '' : 's'} to a new copy of ${data.document.filename}. Your original document was kept unchanged.`);
        const usedProvider = providers.find(item => item.id === data.provider)?.label || data.provider;
        const fallbackNote = data.fallbacks?.length ? ` · fallback after ${data.fallbacks.map(item => providers.find(providerItem => providerItem.id === item.provider)?.label || item.provider).join(', ')}` : '';
        setNotice(`Completed with ${usedProvider} (${data.model})${fallbackNote}.`); setNoticeKind('success');
        return;
      }
      const response = await fetch('/api/chat', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ message: question, conversationId: conversationId || undefined, documentId: selectedDocument || undefined, provider, stream: true }),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || 'AI request failed.');
      }
      if (!response.body) throw new Error('The server did not return a response stream.');
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let completion = null;
      let streamError = null;
      let streamedAnswer = '';
      const handleEvent = block => {
        let event = 'message';
        const dataLines = [];
        for (const line of block.split('\n')) {
          if (line.startsWith('event:')) event = line.slice(6).trim();
          else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
        }
        if (!dataLines.length) return;
        const data = JSON.parse(dataLines.join('\n'));
        if (event === 'conversation') setConversationId(data.conversationId);
        if (event === 'delta') { streamedAnswer += data.text; setAnswer(current => current + data.text); }
        if (event === 'done') completion = data;
        if (event === 'error') streamError = new Error(data.error || 'AI request failed.');
      };
      while (true) {
        const { done, value } = await reader.read();
        buffer += decoder.decode(value || new Uint8Array(), { stream: !done }).replace(/\r\n/g, '\n');
        let boundary;
        while ((boundary = buffer.indexOf('\n\n')) >= 0) {
          const block = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          handleEvent(block);
        }
        if (done) break;
      }
      if (buffer.trim()) handleEvent(buffer);
      if (streamError) throw streamError;
      if (!completion) throw new Error('The AI response stream ended before completion.');
      if (replacePrompt) setPrompt(streamedAnswer);
      const fallbackNote = completion.fallbacks?.length ? ` · fallback after ${completion.fallbacks.map(item => providers.find(providerItem => providerItem.id === item.provider)?.label || item.provider).join(', ')}` : '';
      setNotice(`Answered with ${providers.find(item => item.id === completion.provider)?.label || completion.provider} (${completion.model})${fallbackNote}.`); setNoticeKind('success');
    } catch (error) {
      setNotice(error.message || 'AI request failed. No answer was generated.'); setNoticeKind('error');
    } finally { setBusy(false); }
  };

  const displayName = user?.user_metadata?.full_name || user?.email?.split('@')[0] || 'there';
  return (
    <>
      <header className="dashboard-hero mb-6 glass p-6 rounded-3xl">
        <div><p className="eyebrow font-hand text-base text-violet-600 font-bold">COZY WORKSPACE</p>
          <h1 className="font-hand text-5xl font-normal text-slate-900 max-md:text-4xl">Hello, {displayName}! 👋</h1>
          <p className="font-hand text-xl text-slate-600">Ask questions grounded in your uploaded documents. ♡</p></div>
        <span className="prompt-chip font-hand text-sm font-bold">{documents.length} saved document{documents.length === 1 ? '' : 's'}</span>
      </header>
      <div className="dashboard-grid"><section className="space-y-5">
        <Glass className="p-8 max-md:p-5 rounded-3xl flex items-center gap-6 max-md:flex-col">
          <div className="upload-art"><span>DOCX</span><div>↑</div></div><div className="min-w-0 flex-1">
            <h2 className="font-hand text-4xl font-normal text-slate-900">Add a document ✨</h2>
            <p className="max-w-2xl font-hand text-lg leading-relaxed text-slate-600 mt-1">Store a private copy and extract its text for grounded AI answers.</p>
            <div className="mt-4 flex flex-wrap items-center gap-3"><label className="primary inline-block cursor-pointer rounded-xl px-5 py-2.5 font-hand text-base font-bold text-white shadow-md">
              {busy ? 'Working…' : 'Choose DOCX'}<input type="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={uploadDocument} disabled={busy} className="hidden" />
            </label><small className="font-hand text-sm text-slate-500">Maximum file size: 50 MB</small></div>
          </div>
        </Glass>
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_280px]"><div>
          <label className="section-label font-hand text-xl font-bold" htmlFor="yokai-prompt">What should Yokai AI do?</label>
          <Glass className="p-4 rounded-2xl"><textarea id="yokai-prompt" value={prompt} onChange={event => setPrompt(event.target.value)} maxLength={12000}
            className="h-32 w-full resize-none bg-transparent font-hand text-lg text-slate-900 outline-none placeholder:text-slate-400" placeholder="Ask a question or give Yokai an instruction…" />
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 pt-3">
              <button disabled={busy || !prompt.trim()} onClick={() => ask(`Rewrite this as a clear, specific instruction while preserving its intent. Return only the improved instruction:\n\n${prompt}`, true)} className="font-hand text-base font-bold text-violet-600 hover:underline disabled:opacity-50">✧ Enhance with AI</button>
              <select aria-label="AI provider" value={provider} onChange={event => setProvider(event.target.value)} className="max-w-full rounded-lg border border-violet-200 bg-white/80 px-2 py-1 font-hand text-sm text-slate-700">
                {providers.length ? providers.map(item => <option key={item.id} value={item.id}>{item.label} · {item.model}</option>) : <option value="">No configured models</option>}
              </select>
              <button type="button" disabled={probing || !provider} onClick={checkProvider} className="rounded-lg border border-violet-300 bg-white px-3 py-1 font-hand text-sm font-bold text-violet-700 disabled:opacity-50">{probing ? 'Checking…' : 'Check model'}</button>
            </div>
          </Glass>
          {documents.length > 0 && <label className="mt-3 flex items-center gap-2 font-hand text-base text-slate-700">Use document:
            <select value={selectedDocument} onChange={event => setSelectedDocument(event.target.value)} className="min-w-0 rounded-lg border border-violet-200 bg-white/80 px-2 py-1">
              <option value="">No document context</option>{documents.map(doc => <option key={doc.id} value={doc.id}>{doc.filename}</option>)}
            </select></label>}
        </div><div><label className="section-label font-hand text-xl font-bold">Quick prompts</label><Glass className="p-4 rounded-2xl"><div className="grid gap-2">
          {['Summarize the selected document', 'Explain its key concepts', 'List missing or unclear sections'].map(text => <button className="quick-prompt font-hand text-sm font-bold" key={text} onClick={() => setPrompt(text)}>{text}</button>)}
        </div></Glass></div></div>
        <Glass className="p-5 rounded-2xl flex items-center justify-between gap-4 max-md:flex-col max-md:items-start"><div>
          <b className="font-hand text-3xl font-normal text-slate-900">Ask your selected model</b><small className="block font-hand text-base text-slate-500">Answers are saved with your account. Provider failures return errors, never sample text.</small></div>
          <Button disabled={busy} onClick={() => ask()}>{busy ? 'Working…' : 'Ask Yokai →'}</Button>
        </Glass>
        {notice && <Glass role={noticeKind === 'error' ? 'alert' : 'status'} className={`p-3 font-hand text-base font-bold text-center rounded-xl ${noticeKind === 'error' ? 'text-rose-700' : 'text-violet-700'}`}>{notice}</Glass>}
        {answer && <Glass className="p-5 rounded-2xl"><h2 className="font-hand text-2xl font-bold text-slate-900">Yokai’s answer</h2><p className="mt-2 whitespace-pre-wrap font-hand text-lg leading-relaxed text-slate-800">{answer}</p>{generatedDocument && <a href={generatedDocument.url} download={generatedDocument.filename} className="primary mt-4 inline-block rounded-xl px-5 py-2.5 font-hand text-base font-bold text-white shadow-md">Download completed DOCX</a>}</Glass>}
      </section><Rail /></div>
    </>
  );
}

function Special({ setPage }) {
  return <Glass className="mx-auto max-w-3xl p-8 text-center rounded-3xl"><h1 className="font-hand text-4xl font-bold text-slate-900">Your document copy is ready</h1><p className="mt-3 font-hand text-xl text-slate-600">Open My Documents to download the completed DOCX. The original upload remains available there too.</p><Button className="mt-5" onClick={() => setPage('documents')}>Open My Documents</Button></Glass>;
}

function Collection({ page, user, setPage }) {
  const title = { documents: 'My Documents', jobs: 'Recent Conversations', templates: 'Templates', prompts: 'Saved Prompts', settings: 'Settings', profile: 'User Profile' }[page] || 'Workspace';
  const [documents, setDocuments] = useState([]);
  const [conversations, setConversations] = useState([]);
  const [items, setItems] = useState([]);
  const [itemTitle, setItemTitle] = useState('');
  const [itemInstruction, setItemInstruction] = useState('');
  const [saving, setSaving] = useState(false);
  const [downloading, setDownloading] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (!supabase || !user) return;
      if (page === 'documents') {
        const { data, error: queryError } = await supabase.from('documents').select('id,filename,byte_size,created_at,storage_path,generated_from').order('created_at', { ascending: false });
        if (active) { setDocuments(data || []); setError(queryError?.message || ''); }
      }
      if (page === 'jobs') {
        const { data: { session } } = await supabase.auth.getSession();
        const response = await fetch('/api/conversations', { headers: { Authorization: `Bearer ${session?.access_token || ''}` } });
        const data = await response.json();
        if (active) { setConversations(data.conversations || []); setError(response.ok ? '' : data.error || 'Could not load conversations.'); }
      }
      if (page === 'prompts' || page === 'templates') {
        const table = page === 'prompts' ? 'saved_prompts' : 'document_templates';
        const { data, error: queryError } = await supabase.from(table).select('id,title,instruction,created_at').order('updated_at', { ascending: false });
        if (active) { setItems(data || []); setError(queryError?.message || ''); }
      }
    };
    load().catch(loadError => { if (active) setError(loadError.message || 'Could not load workspace data.'); });
    return () => { active = false; };
  }, [page, user?.id]);

  const downloadDocument = async doc => {
    setDownloading(doc.id); setError('');
    try {
      const { data, error: signedError } = await supabase.storage.from('documents').createSignedUrl(doc.storage_path, 300, { download: doc.filename });
      if (signedError) throw signedError;
      const anchor = document.createElement('a');
      anchor.href = data.signedUrl;
      anchor.download = doc.filename;
      anchor.rel = 'noopener';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    } catch (downloadError) {
      setError(downloadError.message || 'Could not create a secure download link.');
    } finally { setDownloading(''); }
  };

  if (page === 'documents') return (
    <Page title={title}>
      <div className="workspace-grid"><section>
        {error && <Glass role="alert" className="mb-4 p-4 font-hand text-rose-700">{error}</Glass>}
        {!error && documents.length === 0 && <Glass className="p-8 text-center rounded-2xl"><h2 className="font-hand text-3xl text-slate-900">No documents yet</h2><p className="mt-2 font-hand text-lg text-slate-600">Upload a DOCX from your dashboard to keep it in your private workspace.</p><Button className="mt-4" onClick={() => setPage('dashboard')}>Upload a document</Button></Glass>}
        <div className="document-grid gap-5">{documents.map(doc => <Glass className="p-5 rounded-2xl" key={doc.id}>
          <b className="grid h-10 w-9 place-items-center rounded-lg bg-blue-600 text-white font-bold shadow-sm">W</b>
          <h3 className="mt-4 truncate font-hand text-lg font-bold text-slate-900">{doc.filename}</h3>
          <p className="mt-1 font-hand text-sm text-slate-500">{(doc.byte_size / 1024 / 1024).toFixed(2)} MB · {new Date(doc.created_at).toLocaleDateString()}</p>
          {doc.generated_from && <p className="mt-1 font-hand text-sm font-bold text-violet-700">Completed copy · original preserved</p>}
          <button onClick={() => { sessionStorage.setItem('yokai.documentId', doc.id); setPage('dashboard'); }} className="mt-4 font-hand text-sm font-bold text-violet-600 hover:underline">Ask Yokai about this →</button>
          {doc.generated_from && <button disabled={downloading === doc.id} onClick={() => downloadDocument(doc)} className="ml-4 font-hand text-sm font-bold text-violet-600 hover:underline disabled:opacity-50">{downloading === doc.id ? 'Preparing…' : 'Download completed DOCX'}</button>}
        </Glass>)}</div>
      </section><AsidePanel title="Private storage" items={[`${documents.length} saved document${documents.length === 1 ? '' : 's'}`, 'DOCX only · 50 MB max']} /></div>
    </Page>
  );

  if (page === 'jobs') return (
    <Page title={title}>
      {error && <Glass role="alert" className="mb-4 p-4 font-hand text-rose-700">{error}</Glass>}
      {!error && conversations.length === 0 && <Glass className="p-8 text-center rounded-2xl"><h2 className="font-hand text-3xl text-slate-900">No saved conversations yet</h2><p className="mt-2 font-hand text-lg text-slate-600">Your AI chats will appear here after your first question.</p><Button className="mt-4" onClick={() => setPage('dashboard')}>Start a chat</Button></Glass>}
      <div className="grid gap-4">{conversations.map(item => <Glass className="p-5 rounded-2xl" key={item.id}><h2 className="font-hand text-2xl font-bold text-slate-900">{item.title}</h2><p className="font-hand text-sm text-slate-500">{item.chat_messages?.length || 0} saved messages · {new Date(item.created_at).toLocaleString()}</p><p className="mt-3 line-clamp-2 whitespace-pre-wrap font-hand text-base text-slate-700">{item.chat_messages?.at(-1)?.content || ''}</p><button onClick={() => { sessionStorage.setItem('yokai.conversationId', item.id); if (item.document_id) sessionStorage.setItem('yokai.documentId', item.document_id); else sessionStorage.removeItem('yokai.documentId'); setPage('dashboard'); }} className="mt-3 font-hand text-sm font-bold text-violet-600 hover:underline">Open conversation →</button></Glass>)}</div>
    </Page>
  );

  if (page === 'profile') {
    const name = user?.user_metadata?.full_name || user?.email?.split('@')[0] || 'Account';
    const initials = name.split(/\s+/).map(part => part[0]).join('').slice(0, 2).toUpperCase();
    return <Page title={title}><Glass className="p-7 rounded-2xl flex items-center gap-6"><span className="avatar large border border-slate-200">{initials}</span><div><h2 className="font-hand text-4xl font-normal text-slate-900">{name}</h2><p className="font-hand text-lg text-slate-500">{user?.email}</p><p className="mt-2 font-hand text-base text-slate-600">Signed in with Supabase Auth.</p></div></Glass></Page>;
  }

  if (page === 'settings') return <Page title={title}><Glass className="p-6 rounded-2xl"><h2 className="font-hand text-2xl font-bold text-slate-900">AI provider</h2><p className="mt-2 font-hand text-lg text-slate-600">Choose a configured model from the dashboard. Provider credentials stay on the server and are never sent to this page.</p><h2 className="mt-6 font-hand text-2xl font-bold text-slate-900">Account</h2><p className="mt-2 font-hand text-lg text-slate-600">After the workspace migration is applied, documents and conversations are scoped by Supabase row-level security. To delete account data, use the Supabase account controls.</p></Glass></Page>;

  const saveItem = async event => {
    event.preventDefault();
    if (!itemTitle.trim() || !itemInstruction.trim() || !supabase || !user) return;
    setSaving(true); setError('');
    const table = page === 'prompts' ? 'saved_prompts' : 'document_templates';
    const { data, error: saveError } = await supabase.from(table).insert({
      user_id: user.id, title: itemTitle.trim(), instruction: itemInstruction.trim(),
    }).select('id,title,instruction,created_at').single();
    if (saveError) setError(saveError.message);
    else { setItems(current => [data, ...current]); setItemTitle(''); setItemInstruction(''); }
    setSaving(false);
  };

  const removeItem = async id => {
    const table = page === 'prompts' ? 'saved_prompts' : 'document_templates';
    const { error: deleteError } = await supabase.from(table).delete().eq('id', id);
    if (deleteError) setError(deleteError.message); else setItems(current => current.filter(item => item.id !== id));
  };

  const featureName = page === 'templates' ? 'template' : 'saved prompt';
  return <Page title={title}><div className="grid gap-5 lg:grid-cols-[minmax(260px,.8fr)_minmax(0,1.2fr)]">
    <Glass className="p-5 rounded-2xl"><h2 className="font-hand text-2xl font-bold text-slate-900">Save a {featureName}</h2>
      <form onSubmit={saveItem} className="mt-4 grid gap-3"><input required maxLength={100} value={itemTitle} onChange={event => setItemTitle(event.target.value)} placeholder="Title" className="rounded-xl border border-slate-200 bg-white/80 px-3 py-2 font-hand text-lg" />
        <textarea required maxLength={12000} value={itemInstruction} onChange={event => setItemInstruction(event.target.value)} placeholder={page === 'templates' ? 'Instructions to use with this template…' : 'Reusable prompt text…'} className="min-h-36 rounded-xl border border-slate-200 bg-white/80 px-3 py-2 font-hand text-lg" />
        <button type="submit" disabled={saving} className="primary rounded-xl px-4 py-2 font-hand text-base font-bold disabled:opacity-50">{saving ? 'Saving…' : `Save ${featureName}`}</button>
      </form>
    </Glass>
    <section className="grid content-start gap-4">{error && <Glass role="alert" className="p-3 font-hand text-rose-700">{error}</Glass>}
      {!error && items.length === 0 && <Glass className="p-6 text-center rounded-2xl"><p className="font-hand text-lg text-slate-600">No {page === 'templates' ? 'templates' : 'saved prompts'} yet.</p></Glass>}
      {items.map(item => <Glass className="p-5 rounded-2xl" key={item.id}><h2 className="font-hand text-2xl font-bold text-slate-900">{item.title}</h2><p className="mt-2 whitespace-pre-wrap font-hand text-base text-slate-700">{item.instruction}</p>
        <div className="mt-4 flex gap-3 border-t border-slate-200/80 pt-3"><button onClick={() => { sessionStorage.setItem('yokai.prompt', item.instruction); setPage('dashboard'); }} className="font-hand text-sm font-bold text-violet-600 hover:underline">Use in chat →</button><button onClick={() => removeItem(item.id)} className="font-hand text-sm font-bold text-rose-600 hover:underline">Delete</button></div>
      </Glass>)}
    </section></div></Page>;
}

function AsidePanel({ title, items }) {
  return (
    <aside>
      <Glass className="p-5 rounded-2xl">
        <h3 className="section-heading font-hand text-2xl font-bold">{title}</h3>
        <div className="space-y-2 mt-2">
          {items.map(x => (
            <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white/70 px-3 py-2 font-hand text-sm font-bold text-slate-800 shadow-sm" key={x}>
              <span>{x}</span>
              <b className="text-violet-600">✓</b>
            </div>
          ))}
        </div>
      </Glass>
    </aside>
  );
}

function Page({ title, action, children }) {
  return (
    <>
      <header className="page-header mb-6 glass p-6 rounded-3xl">
        <div>
          <p className="eyebrow font-hand text-base text-violet-600 font-bold">YOUR NOTEBOOK</p>
          <h1 className="font-hand text-5xl font-normal text-slate-900">{title}</h1>
          <p className="font-hand text-xl text-slate-600">Manage your saved workspace data.</p>
        </div>
        {action && <Button className="shrink-0">{action}</Button>}
      </header>
      {children}
    </>
  );
}

function App() {
  const [view, setView] = useState('landing');
  const [auth, setAuth] = useState('signin');
  const [page, setPage] = useState('dashboard');
  const [session, setSession] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);

  const go = (next, mode = auth) => {
    history.pushState({ view: next, auth: mode, page: 'dashboard' }, '', next === 'app' ? '#app' : '#' + next);
    setAuth(mode);
    setView(next);
    if (next === 'app') setPage('dashboard');
  };

  const pageGo = next => {
    history.pushState({ view: 'app', page: next }, '', `#app/${next}`);
    setPage(next);
  };

  useEffect(() => {
    const hash = window.location.hash;
    if (hash.startsWith('#app')) {
      setView('app');
      setPage(hash.split('/')[1] || 'dashboard');
    } else if (hash === '#auth') {
      setView('auth');
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    if (!supabase) {
      setAuthLoading(false);
      return () => { mounted = false; };
    }
    supabase.auth.getSession().then(({ data: { session: currentSession } }) => {
      if (mounted) {
        setSession(currentSession);
        setAuthLoading(false);
      }
    }).catch(() => {
      if (mounted) setAuthLoading(false);
    });

    const subscription = supabase.auth.onAuthStateChange((_event, currentSession) => {
      if (mounted) {
        setSession(currentSession);
        setAuthLoading(false);
      }
    }).data.subscription;

    return () => {
      mounted = false;
      subscription?.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (authLoading) return;
    if (session && view === 'auth') {
      history.replaceState({ view: 'app', page: 'dashboard' }, '', '#app');
      setView('app');
      setPage('dashboard');
    } else if (!session && view === 'app') {
      history.replaceState({ view: 'auth', auth: 'signin' }, '', '#auth');
      setView('auth');
      setAuth('signin');
    }
  }, [authLoading, session, view]);

  const logout = async () => {
    await supabase?.auth.signOut();
    history.replaceState({ view: 'auth', auth: 'signin' }, '', '#auth');
    setView('auth');
    setAuth('signin');
  };

  if (authLoading) return null;

  if (view === 'landing') return <Landing go={go} />;

  if (view === 'auth') {
    return (
      <>
        <button
          onClick={() => go('landing')}
          className="fixed left-6 top-6 z-30 flex items-center gap-2 rounded-full border border-slate-300 bg-white/80 px-4 py-2 font-hand text-base font-bold text-slate-700 shadow-sm hover:bg-white transition-all cursor-pointer"
        >
          ← Back to Home
        </button>
        <ConnectedAuth mode={auth} setMode={setAuth} enter={() => go('app')} />
      </>
    );
  }

  if (!session) return null;

  return (
    <div className="app-shell grid min-h-screen w-full grid-cols-[270px_minmax(0,1fr)] gap-6 p-4 max-lg:grid-cols-[230px_minmax(0,1fr)] max-md:block max-md:p-3">
      <Sidebar page={page} setPage={pageGo} onLogout={logout} user={session?.user} />
      <main className="min-w-0 px-2 pb-8 pt-1">
        <button onClick={() => history.back()} className="mb-4 rounded-xl border border-slate-300 bg-white/60 px-3 py-1 font-hand text-base font-bold text-violet-700">
          ← Back
        </button>
        {page === 'dashboard' ? (
        <Dashboard setPage={pageGo} user={session?.user} />
        ) : ['processing', 'completed', 'preview'].includes(page) ? (
          <Special page={page} setPage={pageGo} />
        ) : (
          <Collection page={page} user={session?.user} setPage={pageGo} />
        )}
      </main>
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);
