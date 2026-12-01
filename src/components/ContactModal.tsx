import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, Send, CheckCircle2, Mail, Phone, MapPin, Clock, ArrowRight } from 'lucide-react';
import { usePortfolio } from '../context/PortfolioContext';

export const ContactModal: React.FC = () => {
  const {
    isContactModalOpen,
    setIsContactModalOpen,
    selectedServiceForInquiry,
    addInquiry,
    siteSettings,
    studioProfile,
    services,
    t
  } = usePortfolio();

  const visibleServices = services.filter((s) => s.visible !== false).sort((a, b) => a.order - b.order);
  const serviceOptions = Array.from(
    new Set([
      ...visibleServices.map((s) => s.title),
      ...(selectedServiceForInquiry ? [selectedServiceForInquiry] : [])
    ])
  );

  const [clientName, setClientName] = useState('');
  const [email, setEmail] = useState('');
  const [company, setCompany] = useState('');
  const [service, setService] = useState(selectedServiceForInquiry || serviceOptions[0] || 'Brand Identity');
  const [budget, setBudget] = useState('$5k - $10k');
  const [timeline, setTimeline] = useState('3 - 4 weeks');
  const [message, setMessage] = useState('');
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [referenceId, setReferenceId] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [website, setWebsite] = useState('');

  // Keep service in sync when opened from specific card
  React.useEffect(() => {
    if (selectedServiceForInquiry) {
      setService(selectedServiceForInquiry);
    }
  }, [selectedServiceForInquiry]);

  if (!isContactModalOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientName.trim() || !email.trim() || isSending) return;

    setIsSending(true);
    setSendError('');
    try {
      await addInquiry({
        clientName,
        email,
        company,
        service,
        timeline,
        budget,
        message: message || 'Interested in starting a new design engagement.',
        // Honeypot: hidden from people, ignored by the server when filled.
        ...(website ? { website } : {})
      } as Parameters<typeof addInquiry>[0]);

      const generatedRef = `INQ-${Math.floor(1000 + Math.random() * 9000)}`;
      setReferenceId(generatedRef);
      setIsSubmitted(true);
    } catch (err) {
      setSendError(err instanceof Error ? err.message : 'Could not send your inquiry. Please try again.');
    } finally {
      setIsSending(false);
    }
  };

  const handleClose = () => {
    setIsContactModalOpen(false);
    setTimeout(() => {
      setIsSubmitted(false);
      setMessage('');
    }, 300);
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/80 backdrop-blur-md overflow-y-auto">
        <div className="fixed inset-0" onClick={handleClose} />

        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 15 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 15 }}
          transition={{ duration: 0.25 }}
          className="relative z-10 bg-white text-zinc-900 rounded-[30px] max-w-3xl w-full shadow-2xl border border-zinc-200 overflow-hidden my-auto max-h-[92vh] flex flex-col"
        >
          {/* Header */}
          <div className="flex items-center justify-between px-6 sm:px-8 py-5 border-b border-zinc-100 bg-zinc-50/80 shrink-0">
            <div>
              <span 
                className="text-xs font-bold uppercase tracking-wider block"
                style={{ color: 'var(--theme-primary, #EA580C)' }}
              >
                {t('contact_brief_badge')}
              </span>
              <h3 className="text-xl sm:text-2xl font-extrabold text-zinc-950">
                {t('modal_inquiry_title')}
              </h3>
            </div>
            <button
              onClick={handleClose}
              className="p-2 rounded-full bg-zinc-200/80 hover:bg-zinc-300 text-zinc-700 transition-colors"
              aria-label="Close contact modal"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Body Content */}
          <div className="overflow-y-auto p-6 sm:p-8">
            {isSubmitted ? (
              <motion.div
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                className="py-12 px-4 text-center max-w-md mx-auto space-y-4"
              >
                <div 
                  className="w-16 h-16 rounded-full mx-auto flex items-center justify-center shadow-inner"
                  style={{
                    backgroundColor: 'var(--theme-light, #FFF7ED)',
                    color: 'var(--theme-primary, #EA580C)'
                  }}
                >
                  <CheckCircle2 className="w-9 h-9" />
                </div>
                <h4 className="text-2xl font-bold text-zinc-900">{t('modal_success')}</h4>
                <p className="text-sm text-zinc-600 leading-relaxed">
                  {t('modal_success_desc')}
                </p>
                <div className="p-4 bg-zinc-50 border border-zinc-200 rounded-2xl text-xs text-zinc-600 space-y-1">
                  <p>● Reference: <span className="font-mono font-bold" style={{ color: 'var(--theme-primary, #EA580C)' }}>{referenceId}</span></p>
                  <p>● Guaranteed response within 24 hours.</p>
                </div>
                <div className="pt-4">
                  <button
                    onClick={handleClose}
                    className="w-full text-white py-3 px-6 rounded-full font-semibold text-sm transition-all shadow-sm"
                    style={{ backgroundColor: 'var(--theme-primary, #EA580C)' }}
                  >
                    Done &amp; Return to Portfolio
                  </button>
                </div>
              </motion.div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-12 gap-8">
                
                {/* Left Side: Form */}
                <form onSubmit={handleSubmit} className="md:col-span-8 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-zinc-700 uppercase tracking-wider mb-1.5">
                        {t('modal_name_label')} *
                      </label>
                      <input
                        type="text"
                        required
                        value={clientName}
                        onChange={e => setClientName(e.target.value)}
                        placeholder="e.g. Sarah Jenkins"
                        className="w-full px-4 py-2.5 rounded-xl border border-zinc-300 text-sm outline-none transition-all"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-zinc-700 uppercase tracking-wider mb-1.5">
                        {t('modal_email_label')} *
                      </label>
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={e => setEmail(e.target.value)}
                        placeholder="name@company.com"
                        className="w-full px-4 py-2.5 rounded-xl border border-zinc-300 text-sm outline-none transition-all"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-zinc-700 uppercase tracking-wider mb-1.5">
                        {t('modal_company_label')}
                      </label>
                      <input
                        type="text"
                        value={company}
                        onChange={e => setCompany(e.target.value)}
                        placeholder="e.g. Aura Botanicals"
                        className="w-full px-4 py-2.5 rounded-xl border border-zinc-300 text-sm outline-none transition-all"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-zinc-700 uppercase tracking-wider mb-1.5">
                        {t('modal_service_label')}
                      </label>
                      <select
                        value={service}
                        onChange={e => setService(e.target.value)}
                        className="w-full px-4 py-2.5 rounded-xl border border-zinc-300 text-sm outline-none bg-white transition-all"
                      >
                        {serviceOptions.map((optionTitle) => (
                          <option key={optionTitle} value={optionTitle}>
                            {optionTitle}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-zinc-700 uppercase tracking-wider mb-1.5">
                      {t('modal_message_label')}
                    </label>
                    <textarea
                      rows={3}
                      value={message}
                      onChange={e => setMessage(e.target.value)}
                      placeholder="Tell us about your brand goals, target dates, or deliverables..."
                      className="w-full px-4 py-2.5 rounded-xl border border-zinc-300 text-sm outline-none transition-all"
                    />
                  </div>

                  <input
                    type="text"
                    name="website"
                    tabIndex={-1}
                    autoComplete="off"
                    aria-hidden="true"
                    value={website}
                    onChange={(e) => setWebsite(e.target.value)}
                    className="hidden"
                  />

                  {sendError && (
                    <p className="text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-xl p-2.5">{sendError}</p>
                  )}

                  <button
                    type="submit"
                    disabled={isSending}
                    className="w-full text-white py-3.5 px-6 rounded-full font-bold text-sm shadow-md transition-all flex items-center justify-center gap-2 hover:opacity-95 disabled:opacity-60"
                    style={{ backgroundColor: 'var(--theme-primary, #EA580C)' }}
                  >
                    <Send className={`w-4 h-4 ${isSending ? 'animate-pulse' : ''}`} />
                    <span>{t('modal_submit')}</span>
                  </button>
                </form>

                {/* Right Side: Direct Contact Details & Availability */}
                <div className="md:col-span-4 bg-zinc-50 rounded-2xl p-6 border border-zinc-200/80 flex flex-col justify-between space-y-6">
                  <div className="space-y-4">
                    <h4 className="text-xs uppercase tracking-wider text-zinc-400 font-bold">
                      Direct Information
                    </h4>

                    <div className="space-y-3.5 text-xs text-zinc-700">
                      <div className="flex items-start gap-2.5">
                        <Mail className="w-4 h-4 shrink-0 mt-0.5" style={{ color: 'var(--theme-primary, #0891B2)' }} />
                        <div>
                          <p className="font-semibold text-zinc-900">Email Directly</p>
                          <a href={`mailto:${siteSettings.contactEmail}`} className="text-zinc-600 hover:underline">
                            {siteSettings.contactEmail}
                          </a>
                        </div>
                      </div>

                      <div className="flex items-start gap-2.5">
                        <Phone className="w-4 h-4 shrink-0 mt-0.5" style={{ color: 'var(--theme-primary, #0891B2)' }} />
                        <div>
                          <p className="font-semibold text-zinc-900">Studio Direct Line</p>
                          <a
                            href={`tel:${(siteSettings.contactPhone || '').replace(/[^0-9+]/g, '')}`}
                            className="text-zinc-600 hover:underline"
                          >
                            {siteSettings.contactPhone}
                          </a>
                        </div>
                      </div>

                      <div className="flex items-start gap-2.5">
                        <MapPin className="w-4 h-4 shrink-0 mt-0.5" style={{ color: 'var(--theme-primary, #0891B2)' }} />
                        <div>
                          <p className="font-semibold text-zinc-900">Studio Base</p>
                          <p className="text-zinc-600">{studioProfile.location || siteSettings.address}</p>
                        </div>
                      </div>

                      <div className="flex items-start gap-2.5">
                        <Clock className="w-4 h-4 shrink-0 mt-0.5" style={{ color: 'var(--theme-primary, #0891B2)' }} />
                        <div>
                          <p className="font-semibold text-zinc-900">Working Hours</p>
                          <p className="text-zinc-600">{siteSettings.workingHours}</p>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div
                    className="p-3.5 rounded-xl border text-xs text-zinc-700"
                    style={{
                      backgroundColor: 'var(--theme-light, #ECFEFF)',
                      borderColor: 'var(--theme-border, #A5F3FC)'
                    }}
                  >
                    <p className="font-semibold mb-1" style={{ color: 'var(--theme-primary, #0891B2)' }}>
                      Looking for a quick chat?
                    </p>
                    <p className="text-zinc-600 leading-snug">
                      We offer free 20-minute strategic chemistry calls to assess project fit.
                    </p>
                  </div>
                </div>

              </div>
            )}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
