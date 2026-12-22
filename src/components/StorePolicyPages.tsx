import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  RefreshCw,
  FileText,
  Truck,
  Phone,
  Mail,
  MapPin,
  Clock,
  MessageCircle,
  Package,
  Search,
  CheckCircle2,
  Clock3,
  XCircle,
  AlertCircle,
  Copy,
  ExternalLink,
  ChevronRight,
  Send,
  UserX,
} from 'lucide-react';
import { StoreSettings, Order } from '../types/store';
import { OrderTrackingPage } from './OrderTrackingPage';
import { PolicyDocument } from './PolicyDocument';
import { CUSTOMER_PROTECTION } from '../data/policies';
import { ACCOUNT_DELETION } from '../data/accountDeletion';
import { PUSH_PRIVACY } from '../data/pushPrivacy';
import { DeleteAccountPanel } from './DeleteAccount';

export type PolicyPageType =
  | 'REFUND_POLICY'
  | 'TERMS'
  | 'PRIVACY_POLICY'
  | 'SHIPPING_POLICY'
  | 'CONTACT_US'
  | 'DELETE_ACCOUNT'
  | 'ORDER_TRACKING';

interface StorePolicyPagesProps {
  page: PolicyPageType;
  settings: StoreSettings;
  onNavigate: (page: PolicyPageType | 'HOME' | 'CATALOG') => void;
  initialOrderNumber?: string;
  initialPhone?: string;
  /** Private access token of the order (saved on this device when it was placed) */
  initialToken?: string;
  /** Opens the sign-in window */
  onSignIn: () => void;
  /** Opens another of the customer's orders on the tracking page */
  onOpenOrder?: (orderNumber: string) => void;
}

export const StorePolicyPages: React.FC<StorePolicyPagesProps> = ({
  page,
  settings,
  onNavigate,
  initialOrderNumber = '',
  initialPhone = '',
  initialToken = '',
  onSignIn,
  onOpenOrder,
}) => {
  // The store's WhatsApp number in digits; empty until the settings are loaded (the links then do nothing)
  const cleanWa = String(settings.whatsappNumber || settings.helplineWhatsApp || '').replace(/[^0-9]/g, '');
  const displayWa = settings.helplineWhatsAppFormatted || (cleanWa ? `+${cleanWa}` : '');
  const waLink = (text: string) => (cleanWa ? `https://wa.me/${cleanWa}?text=${encodeURIComponent(text)}` : undefined);
  const storeEmail = settings.helplineEmail || settings.contactEmail || settings.supportEmail || '';

  // Contact Form states
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactOrderNum, setContactOrderNum] = useState('');
  const [contactMessage, setContactMessage] = useState('');
  const [contactSubmitted, setContactSubmitted] = useState(false);
  const [contactSending, setContactSending] = useState(false);
  const [contactError, setContactError] = useState('');

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contactName.trim() || !contactMessage.trim()) return;
    if (!contactEmail.trim() && !contactPhone.trim()) {
      setContactError('Please give your phone number or email address, so that we can answer you.');
      return;
    }
    setContactError('');
    setContactSending(true);
    try {
      const res = await fetch('/api/helpline/contact-ticket', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: contactName,
          email: contactEmail,
          phone: contactPhone,
          orderNumber: contactOrderNum,
          category: 'GENERAL_INQUIRY',
          subject: contactOrderNum ? `Inquiry regarding Order #${contactOrderNum}` : 'Storefront Customer Inquiry',
          message: contactMessage,
          channel: 'WEB_FORM',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        setContactError(data.error || 'Your message was not sent. Please try again, or write to us on WhatsApp.');
        return;
      }
      setContactSubmitted(true);
      setContactMessage('');
    } catch (err) {
      console.warn('Failed to submit contact ticket:', err);
      setContactError('Your message was not sent. Please check your internet connection and try again.');
    } finally {
      setContactSending(false);
    }
  };

  // **bold** only: any other HTML in the saved policy text is shown as text, never run as a page part
  const boldOnly = (text: string) =>
    text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');

  // Render markdown-like paragraphs and headings
  const renderFormattedContent = (content?: string) => {
    if (!content) return null;
    const lines = content.split('\n');
    return lines.map((line, idx) => {
      const trimmed = line.trim();
      if (trimmed.startsWith('### ')) {
        return (
          <h2 key={idx} className="text-xl sm:text-2xl font-display font-semibold text-[#141413] mt-8 mb-4 border-b border-black/[0.08] pb-2">
            {trimmed.replace('### ', '')}
          </h2>
        );
      }
      if (trimmed.startsWith('#### ')) {
        return (
          <h3 key={idx} className="text-base font-semibold text-[#141413] mt-6 mb-2">
            {trimmed.replace('#### ', '')}
          </h3>
        );
      }
      if (trimmed.startsWith('- ')) {
        const itemText = trimmed.replace('- ', '');
        return (
          <li key={idx} className="ml-5 list-disc text-sm text-[#444340] leading-relaxed my-1">
            <span dangerouslySetInnerHTML={{ __html: boldOnly(itemText) }} />
          </li>
        );
      }
      if (!trimmed) {
        return <div key={idx} className="h-3" />;
      }
      return (
        <p key={idx} className="text-sm text-[#444340] leading-relaxed my-2">
          <span dangerouslySetInnerHTML={{ __html: boldOnly(trimmed) }} />
        </p>
      );
    });
  };

  const getPageTitleAndIcon = () => {
    switch (page) {
      case 'REFUND_POLICY':
        return {
          title: 'Customer Protection & Returns',
          subtitle: 'Original products, 7-day returns and simple refunds on every order',
          icon: <RefreshCw className="w-6 h-6 text-[#141413]" />,
        };
      case 'TERMS':
        return {
          title: 'Terms & Conditions',
          subtitle: 'Official customer agreement, pricing, and service terms',
          icon: <FileText className="w-6 h-6 text-[#141413]" />,
        };
      case 'PRIVACY_POLICY':
        return {
          title: 'Privacy Policy',
          subtitle: 'How we safeguard your personal information and transaction data',
          icon: <ShieldCheck className="w-6 h-6 text-[#141413]" />,
        };
      case 'SHIPPING_POLICY':
        return {
          title: 'Shipping & Delivery Policy',
          subtitle: 'Nationwide logistics, courier partners, and transit timelines',
          icon: <Truck className="w-6 h-6 text-[#141413]" />,
        };
      case 'CONTACT_US':
        return {
          title: 'Contact Us & Customer Support',
          subtitle: 'Reach our team directly via WhatsApp, phone, or message form',
          icon: <Phone className="w-6 h-6 text-[#141413]" />,
        };
      case 'DELETE_ACCOUNT':
        return {
          title: 'Delete Your Account',
          subtitle: 'What is deleted, what we must keep, and how to change your mind',
          icon: <UserX className="w-6 h-6 text-[#141413]" />,
        };
      case 'ORDER_TRACKING':
        return {
          title: 'Live Order Tracking',
          subtitle: 'Track your package, courier details, and real-time delivery status',
          icon: <Package className="w-6 h-6 text-[#141413]" />,
        };
    }
  };

  // Order tracking has its own page layout
  if (page === 'ORDER_TRACKING') {
    return (
      <OrderTrackingPage
        settings={settings}
        onNavigate={onNavigate}
        initialOrderNumber={initialOrderNumber}
        initialPhone={initialPhone}
        initialToken={initialToken}
      />
    );
  }

  const pageMeta = getPageTitleAndIcon();

  return (
    <div className="min-h-screen bg-[#FBFBF9] text-[#141413]">
      {/* Top Breadcrumb Navigation Bar */}
      <div className="border-b border-black/[0.08] bg-white sticky top-0 z-20">
        <div className="max-w-[1240px] mx-auto px-6 py-3.5 flex items-center justify-between text-xs">
          <nav className="flex items-center gap-2 text-[#787774]">
            <button
              onClick={() => onNavigate('HOME')}
              className="hover:text-[#141413] font-medium cursor-pointer transition-colors"
            >
              Home
            </button>
            <ChevronRight className="w-3.5 h-3.5" />
            <button
              onClick={() => onNavigate('CATALOG')}
              className="hover:text-[#141413] font-medium cursor-pointer transition-colors"
            >
              Shop
            </button>
            <ChevronRight className="w-3.5 h-3.5" />
            <span className="text-[#141413] font-semibold">{pageMeta.title}</span>
          </nav>

          <div className="flex items-center gap-3">
            {/* Quick WhatsApp Header Link */}
            <a
              href={waLink(`Assalam-o-Alaikum! I have a question regarding ${settings.storeName || 'your store'}.`)}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-[11px] rounded transition-colors shadow-xs"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>WhatsApp Support</span>
            </a>
            <button
              onClick={() => onNavigate('HOME')}
              className="px-3 py-1 border border-black/15 text-[11px] font-medium hover:border-black cursor-pointer transition-colors"
            >
              Back to Store
            </button>
          </div>
        </div>
      </div>

      {/* Hero Header */}
      <div className="bg-[#141413] text-[#FBFBF9] py-12 px-6">
        <div className="max-w-[1240px] mx-auto">
          <div className="flex items-center gap-3 mb-2">
            <div className="p-2.5 bg-white/10 rounded-sm text-emerald-400">
              {pageMeta.icon}
            </div>
            <div className="text-xs uppercase tracking-widest text-[#C5A059] font-semibold">
              {settings.storeName || 'Official Storefront'}
            </div>
          </div>
          <h1 className="text-3xl sm:text-4xl font-display font-medium tracking-tight">
            {pageMeta.title}
          </h1>
          <p className="text-white/60 text-sm mt-2 max-w-2xl leading-relaxed">
            {pageMeta.subtitle}
          </p>
        </div>
      </div>

      {/* Main Container */}
      <div className="max-w-[1240px] mx-auto px-6 py-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
          {/* Main Content Area */}
          <div className="lg:col-span-8 bg-white border border-black/[0.08] p-6 sm:p-10 rounded shadow-xs">
            {/* 1. REFUND POLICY */}
            {page === 'REFUND_POLICY' && (
              <div className="space-y-4">
                <h2 className="text-xl font-display font-medium text-[#141413]">Customer Protection Policy</h2>
                <PolicyDocument intro={CUSTOMER_PROTECTION.intro} sections={CUSTOMER_PROTECTION.sections} />
                <div className="mt-6 p-4 bg-emerald-50 border border-emerald-300 rounded flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                  <div>
                    <h4 className="text-xs font-bold text-emerald-950 uppercase tracking-wider">
                      Need a return or replacement?
                    </h4>
                    <p className="text-xs text-emerald-800 mt-0.5">
                      Open your delivered order with “Track order” in the ☰ menu and tap “Return or replace”. You can also reach us on WhatsApp.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2 shrink-0">
                    <a
                      href={waLink('Assalam-o-Alaikum! I would like to request a return/refund for my order.')}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded transition-colors"
                    >
                      <MessageCircle className="w-4 h-4" />
                      WhatsApp
                    </a>
                  </div>
                </div>
                {settings.refundPolicy?.trim() && (
                  <div className="pt-6 mt-6 border-t border-black/10">
                    <h3 className="text-sm font-bold uppercase tracking-wider text-[#141413] mb-2">More details</h3>
                    {renderFormattedContent(settings.refundPolicy)}
                  </div>
                )}
              </div>
            )}

            {/* 2. TERMS & CONDITIONS */}
            {page === 'TERMS' && (
              <div className="space-y-4">
                {renderFormattedContent(settings.termsAndConditions)}
              </div>
            )}

            {/* 3. PRIVACY POLICY */}
            {page === 'PRIVACY_POLICY' && (
              <div className="space-y-4">
                {renderFormattedContent(settings.privacyPolicy)}
                <p className="pt-6 mt-6 border-t border-black/10 text-sm text-[#444340] leading-relaxed">
                  <strong className="text-[#141413]">{PUSH_PRIVACY.title}</strong> {PUSH_PRIVACY.text}
                </p>
                <p className="text-sm text-[#444340] leading-relaxed">
                  <strong className="text-[#141413]">Delete your account.</strong> You can delete your account and the personal details saved with it at any time.{' '}
                  <button type="button" onClick={() => onNavigate('DELETE_ACCOUNT')} className="underline underline-offset-2 font-medium text-[#141413] cursor-pointer py-1">
                    See how it works and what we must keep
                  </button>
                </p>
              </div>
            )}

            {/* 3b. DELETE THE OWN ACCOUNT */}
            {page === 'DELETE_ACCOUNT' && (
              <div className="space-y-8">
                <PolicyDocument intro={ACCOUNT_DELETION.intro} sections={ACCOUNT_DELETION.sections} />
                <DeleteAccountPanel onSignIn={onSignIn} />
              </div>
            )}

            {/* 4. SHIPPING POLICY */}
            {page === 'SHIPPING_POLICY' && (
              <div className="space-y-4">
                {renderFormattedContent(settings.shippingPolicy)}
              </div>
            )}

            {/* 5. CONTACT US */}
            {page === 'CONTACT_US' && (
              <div className="space-y-8">
                <div>
                  <p className="text-sm text-[#444340] leading-relaxed">
                    {settings.contactUsContent ||
                      'We are dedicated to providing prompt, professional assistance. Reach out through any of our channels below:'}
                  </p>
                </div>

                {/* Primary WhatsApp Click-To-Chat Banner */}
                <div className="p-6 bg-emerald-50 border-2 border-emerald-500 rounded-lg shadow-xs space-y-4">
                  <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-12 h-12 rounded-full bg-emerald-600 flex items-center justify-center text-white shrink-0">
                        <MessageCircle className="w-6 h-6" />
                      </div>
                      <div>
                        <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">
                          Instant Response Channel
                        </div>
                        <h2 className="text-lg font-bold text-emerald-950">
                          Chat on WhatsApp{displayWa ? `: ${displayWa}` : ''}
                        </h2>
                        <p className="text-xs text-emerald-700">
                          {settings.helplineHours || 'Available Monday – Saturday: 9:00 AM – 9:00 PM PKT'}
                        </p>
                      </div>
                    </div>
                    <a
                      href={waLink(`Assalam-o-Alaikum! I have an inquiry for ${settings.storeName || 'your store'}.`)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-2 px-6 py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm rounded shadow-sm transition-colors w-full sm:w-auto"
                    >
                      <MessageCircle className="w-4 h-4" />
                      Open WhatsApp Chat
                    </a>
                  </div>
                </div>

                {/* Direct Contact Cards Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="p-4 bg-[#FAF9F5] border border-black/[0.08] rounded space-y-1">
                    <div className="flex items-center gap-2 text-xs font-bold text-[#141413] uppercase tracking-wider">
                      <Mail className="w-4 h-4 text-[#8C6D46]" />
                      <span>Email Support</span>
                    </div>
                    <a
                      href={storeEmail ? `mailto:${storeEmail}` : undefined}
                      className="text-xs font-mono text-blue-600 hover:underline block pt-1"
                    >
                      {storeEmail || '\u00a0'}
                    </a>
                    <p className="text-[11px] text-[#787774]">Inquiries replied within 24 hours.</p>
                  </div>

                  {/* Phone and address come only from Admin → Settings → 05 (Helpline); empty = not shown */}
                  {settings.helplinePhone?.trim() && (
                    <div className="p-4 bg-[#FAF9F5] border border-black/[0.08] rounded space-y-1">
                      <div className="flex items-center gap-2 text-xs font-bold text-[#141413] uppercase tracking-wider">
                        <Phone className="w-4 h-4 text-[#8C6D46]" />
                        <span>Phone Helpline</span>
                      </div>
                      <a href={`tel:${settings.helplinePhone.replace(/[^\d+]/g, '')}`} className="text-xs font-mono text-[#141413] font-bold block pt-1">
                        {settings.helplinePhone}
                      </a>
                      <p className="text-[11px] text-[#787774]">Direct operator desk during working hours.</p>
                    </div>
                  )}

                  {settings.address?.trim() && (
                    <div className="p-4 bg-[#FAF9F5] border border-black/[0.08] rounded space-y-1 sm:col-span-2">
                      <div className="flex items-center gap-2 text-xs font-bold text-[#141413] uppercase tracking-wider">
                        <MapPin className="w-4 h-4 text-[#8C6D46]" />
                        <span>Head Office & Warehouse</span>
                      </div>
                      <p className="text-xs text-[#2A2A28] pt-1">{settings.address}</p>
                      <p className="text-[11px] text-[#787774]">Order fulfillment and return processing hub.</p>
                    </div>
                  )}
                </div>

                {/* Send Us a Message Form */}
                <div className="border-t border-black/[0.08] pt-8 space-y-4">
                  <h2 className="text-lg font-bold text-[#141413]">
                    Send Us an Inquiry Message
                  </h2>
                  <p className="text-xs text-[#575653]">
                    Fill in your details below and our customer desk will attend to your request promptly. We need a phone number or an email address to answer you.
                  </p>

                  {contactSubmitted ? (
                    <div className="p-5 bg-emerald-50 border border-emerald-300 rounded text-center space-y-2">
                      <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
                      <div className="text-sm font-bold text-emerald-950">
                        Inquiry Received Successfully!
                      </div>
                      <p className="text-xs text-emerald-800">
                        Thank you for reaching out. A representative will contact you via WhatsApp or Email shortly.
                      </p>
                      <button
                        type="button"
                        onClick={() => setContactSubmitted(false)}
                        className="mt-3 px-4 py-1.5 bg-emerald-700 text-white text-xs font-medium rounded cursor-pointer"
                      >
                        Submit Another Message
                      </button>
                    </div>
                  ) : (
                    <form onSubmit={handleContactSubmit} className="space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-semibold text-[#141413] mb-1">
                            Your Name *
                          </label>
                          <input
                            type="text"
                            required
                            value={contactName}
                            onChange={(e) => setContactName(e.target.value)}
                            placeholder="Full name"
                            className="w-full px-3.5 py-2.5 bg-[#FAF9F5] border border-black/20 text-xs focus:border-black focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-[#141413] mb-1">
                            Phone / WhatsApp Number
                          </label>
                          <input
                            type="tel"
                            value={contactPhone}
                            onChange={(e) => setContactPhone(e.target.value)}
                            placeholder="03XXXXXXXXX"
                            className="w-full px-3.5 py-2.5 bg-[#FAF9F5] border border-black/20 text-xs focus:border-black focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-[#141413] mb-1">
                            Email Address
                          </label>
                          <input
                            type="email"
                            value={contactEmail}
                            onChange={(e) => setContactEmail(e.target.value)}
                            placeholder="you@example.com"
                            className="w-full px-3.5 py-2.5 bg-[#FAF9F5] border border-black/20 text-xs focus:border-black focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-[#141413] mb-1">
                            Order Reference (Optional)
                          </label>
                          <input
                            type="text"
                            value={contactOrderNum}
                            onChange={(e) => setContactOrderNum(e.target.value.toUpperCase())}
                            placeholder="ORD-XXXXXX"
                            className="w-full px-3.5 py-2.5 bg-[#FAF9F5] border border-black/20 text-xs font-mono uppercase focus:border-black focus:outline-none"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#141413] mb-1">
                          Message / Query Details *
                        </label>
                        <textarea
                          rows={4}
                          required
                          value={contactMessage}
                          onChange={(e) => setContactMessage(e.target.value)}
                          placeholder="How can we assist you with our products or your order?"
                          className="w-full px-3.5 py-2.5 bg-[#FAF9F5] border border-black/20 text-xs focus:border-black focus:outline-none"
                        />
                      </div>
                      {contactError && (
                        <p role="alert" className="text-xs text-red-700 bg-red-50 border border-red-200 rounded px-3 py-2">
                          {contactError}
                        </p>
                      )}
                      <div className="flex justify-end">
                        <button
                          type="submit"
                          disabled={contactSending}
                          className="px-6 py-2.5 bg-[#141413] hover:bg-[#2A2A28] disabled:opacity-50 text-white font-semibold text-xs rounded flex items-center gap-2 cursor-pointer transition-colors"
                        >
                          <Send className="w-3.5 h-3.5" />
                          {contactSending ? 'Submitting...' : 'Submit Inquiry'}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              </div>
            )}

          </div>

          {/* Quick Navigation & Policy Sidebar */}
          <div className="lg:col-span-4 space-y-6">
            {/* Quick Links Menu */}
            <div className="bg-white border border-black/[0.08] p-5 rounded shadow-xs space-y-3">
              <div className="text-xs font-bold uppercase tracking-wider text-[#141413] border-b border-black/[0.08] pb-2">
                Store Policies & Legal
              </div>
              <ul className="space-y-1.5 text-xs">
                <li>
                  <button
                    onClick={() => onNavigate('REFUND_POLICY')}
                    className={`w-full text-left px-3 py-2 rounded flex items-center justify-between transition-colors cursor-pointer ${
                      page === 'REFUND_POLICY'
                        ? 'bg-[#141413] text-white font-semibold'
                        : 'text-[#444340] hover:bg-[#FAF9F5]'
                    }`}
                  >
                    <span>Refund & Return Policy</span>
                    <ChevronRight className="w-3.5 h-3.5 opacity-60" />
                  </button>
                </li>
                <li>
                  <button
                    onClick={() => onNavigate('TERMS')}
                    className={`w-full text-left px-3 py-2 rounded flex items-center justify-between transition-colors cursor-pointer ${
                      page === 'TERMS'
                        ? 'bg-[#141413] text-white font-semibold'
                        : 'text-[#444340] hover:bg-[#FAF9F5]'
                    }`}
                  >
                    <span>Terms & Conditions</span>
                    <ChevronRight className="w-3.5 h-3.5 opacity-60" />
                  </button>
                </li>
                <li>
                  <button
                    onClick={() => onNavigate('PRIVACY_POLICY')}
                    className={`w-full text-left px-3 py-2 rounded flex items-center justify-between transition-colors cursor-pointer ${
                      page === 'PRIVACY_POLICY'
                        ? 'bg-[#141413] text-white font-semibold'
                        : 'text-[#444340] hover:bg-[#FAF9F5]'
                    }`}
                  >
                    <span>Privacy Policy</span>
                    <ChevronRight className="w-3.5 h-3.5 opacity-60" />
                  </button>
                </li>
                <li>
                  <button
                    onClick={() => onNavigate('SHIPPING_POLICY')}
                    className={`w-full text-left px-3 py-2 rounded flex items-center justify-between transition-colors cursor-pointer ${
                      page === 'SHIPPING_POLICY'
                        ? 'bg-[#141413] text-white font-semibold'
                        : 'text-[#444340] hover:bg-[#FAF9F5]'
                    }`}
                  >
                    <span>Shipping & Delivery Policy</span>
                    <ChevronRight className="w-3.5 h-3.5 opacity-60" />
                  </button>
                </li>
                <li>
                  <button
                    onClick={() => onNavigate('CONTACT_US')}
                    className={`w-full text-left px-3 py-2 rounded flex items-center justify-between transition-colors cursor-pointer ${
                      page === 'CONTACT_US'
                        ? 'bg-[#141413] text-white font-semibold'
                        : 'text-[#444340] hover:bg-[#FAF9F5]'
                    }`}
                  >
                    <span>Contact Us</span>
                    <ChevronRight className="w-3.5 h-3.5 opacity-60" />
                  </button>
                </li>
              </ul>
            </div>

            {/* Direct WhatsApp Callout Card */}
            <div className="bg-emerald-900 text-white p-6 rounded shadow-xs space-y-3">
              <div className="flex items-center gap-2 text-emerald-300 text-xs font-bold uppercase tracking-wider">
                <MessageCircle className="w-4 h-4" />
                <span>WhatsApp Helpline</span>
              </div>
              <h2 className="text-base font-bold text-white leading-snug">
                Need Instant Assistance With Your Order?
              </h2>
              <p className="text-xs text-emerald-100 leading-relaxed">
                Connect directly with our customer concierge desk on WhatsApp for sizing advice, payment verification, and dispatch updates.
              </p>
              <a
                href={waLink(`Assalam-o-Alaikum! I would like help from ${settings.storeName || 'the store'}.`)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 w-full py-2.5 bg-emerald-500 hover:bg-emerald-400 text-[#064e3b] font-bold text-xs rounded transition-colors shadow-xs"
              >
                <MessageCircle className="w-4 h-4 fill-current" />
                Chat Now{displayWa ? `: ${displayWa}` : ''}
              </a>
            </div>

            {/* Safe Shopping Guarantee Card */}
            <div className="bg-white border border-black/[0.08] p-5 rounded space-y-2 text-xs">
              <div className="flex items-center gap-2 font-bold text-[#141413]">
                <ShieldCheck className="w-4 h-4 text-[#8C6D46]" />
                <span>Verified Merchant Assurance</span>
              </div>
              <p className="text-[#575653] leading-relaxed text-[11px]">
                Nationwide verified delivery with Cash on Delivery (COD) and real-time shipment monitoring across Pakistan.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
