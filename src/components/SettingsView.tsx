import { useState } from 'react';
import { ChevronDown, ChevronRight, ChevronUp, FileText, MessageCircle, ShieldCheck, Sparkles, X } from 'lucide-react';
import { EngineeringView } from './EngineeringView';
import type { AppLanguage, ProtocolMode, SplitAppItem, UserSettings } from '../types/piligrim';

interface SettingsViewProps {
  lang: AppLanguage;
  onChangeLang: (lang: AppLanguage) => void;
  settings: UserSettings;
  onToggleSetting: (key: keyof UserSettings) => void;
  apps: SplitAppItem[];
  onToggleAppBypass: (id: string) => void;
  protocolMode: ProtocolMode;
  onChangeProtocolMode: (mode: ProtocolMode) => void;
  onOpenAmbassador?: () => void;
  onOpenSupport?: () => void;
}

export function SettingsView({
  lang,
  onChangeLang,
  settings,
  onToggleSetting,
  apps,
  onToggleAppBypass,
  protocolMode,
  onChangeProtocolMode,
  onOpenAmbassador,
  onOpenSupport,
}: SettingsViewProps) {
  const isEn = lang === 'en';
  const [bayExpanded, setBayExpanded] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);

  const rows: Array<{ key: keyof UserSettings; title: string; subtitle: string }> = [
    {
      key: 'killSwitch',
      title: isEn ? 'Leak protection (Kill Switch)' : 'Защита от утечек (Kill Switch)',
      subtitle: isEn
        ? 'Block direct unencrypted traffic outside the active encrypted tunnel'
        : 'Блокировать прямой трафик вне активного защищённого туннеля на устройстве',
    },
  ];

  return (
    <div className="space-y-6 pb-32 lg:pb-8">
      <div className="border-b border-white/[0.08] pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-luxury text-2xl font-semibold tracking-tight text-[#F4EFE6]">
            {isEn ? 'Settings' : 'Настройки'}
          </h1>
          <p className="text-xs sm:text-sm text-[#A8A095] mt-1">
            {isEn
              ? 'Device controls, app routing, and protected service bay.'
              : 'Параметры работы Pilgrim на устройстве и служебный отсек.'}
          </p>
        </div>

        <div
          className="inline-flex items-center p-1 bg-[#0C101B] border border-white/[0.08] rounded-xl self-start"
          role="group"
          aria-label={isEn ? 'Interface language' : 'Язык интерфейса'}
        >
          <button
            type="button"
            onClick={() => onChangeLang('ru')}
            className={`min-h-[40px] px-4 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              lang === 'ru'
                ? 'bg-[#D6B87C] text-[#090B10] font-semibold'
                : 'text-[#A8A095] hover:text-[#F4EFE6]'
            }`}
          >
            Русский
          </button>
          <button
            type="button"
            onClick={() => onChangeLang('en')}
            className={`min-h-[40px] px-4 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              lang === 'en'
                ? 'bg-[#D6B87C] text-[#090B10] font-semibold'
                : 'text-[#A8A095] hover:text-[#F4EFE6]'
            }`}
          >
            English
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-6 bg-[#0C101B]/95 border border-white/[0.08] rounded-2xl divide-y divide-white/[0.06]">
          {rows.map((row) => {
            const active = settings[row.key];
            return (
              <div key={row.key} className="p-4 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-[#F4EFE6]">{row.title}</div>
                  <div className="text-xs text-[#9B9488] mt-0.5">{row.subtitle}</div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={active}
                  aria-label={row.title}
                  onClick={() => onToggleSetting(row.key)}
                  className={`relative w-12 h-7 rounded-full transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D6B87C] ${
                    active ? 'bg-[#D6B87C]' : 'bg-[#232838]'
                  }`}
                >
                  <span
                    className={`block w-5 h-5 rounded-full bg-white transition-transform duration-200 ${
                      active ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            );
          })}
        </section>

        <section className="lg:col-span-6 bg-[#0C101B]/95 border border-white/[0.08] rounded-2xl p-5 space-y-3">
          <div>
            <h2 className="text-sm font-semibold text-[#F4EFE6]">
              {isEn ? 'App exceptions' : 'Исключения приложений'}
            </h2>
            <p className="text-xs text-[#9B9488] mt-0.5">
              {isEn
                ? 'Selected apps connect directly without tunnel (banking, local services).'
                : 'Отмеченные приложения работают напрямую (банки, госсервисы).'}
            </p>
          </div>

          <div className="divide-y divide-white/[0.06]">
            {apps.map((app) => (
              <div key={app.id} className="py-3 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-[#F4EFE6]">{app.name}</div>
                  <div className="text-xs font-mono text-[#6E7689] truncate">{app.packageName}</div>
                </div>
                <button
                  type="button"
                  onClick={() => onToggleAppBypass(app.id)}
                  className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    app.bypassVpn
                      ? 'bg-[#181F31] text-[#F4EFE6] border border-white/[0.14]'
                      : 'bg-transparent text-[#9B9488] border border-white/[0.07] hover:text-[#F4EFE6]'
                  }`}
                >
                  {app.bypassVpn
                    ? isEn
                      ? 'Direct'
                      : 'Напрямую'
                    : isEn
                      ? 'Via Pilgrim'
                      : 'Через Pilgrim'}
                </button>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Store-compliant Privacy summary & Engineering Bay inside Settings */}
      <div className="space-y-3">
        <button
          type="button"
          onClick={() => setPrivacyOpen(true)}
          className="w-full min-h-[56px] px-5 py-3.5 rounded-2xl bg-[#0C101B]/95 border border-white/[0.08] hover:border-[#D6B87C]/30 flex items-center justify-between gap-4 text-left transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-3">
            <FileText className="w-4 h-4 text-[#E7CFA2] shrink-0" />
            <div>
              <div className="text-sm font-medium text-[#F4EFE6]">
                {isEn ? 'Privacy & VpnService Policy' : 'Политика конфиденциальности и защита данных'}
              </div>
              <div className="text-xs text-[#9B9488]">
                {isEn
                  ? 'No activity logs, encrypted transport, Play Store compliant'
                  : 'Отсутствие логов трафика и условия использования Android VpnService'}
              </div>
            </div>
          </div>
          <ShieldCheck className="w-4 h-4 text-[#E7CFA2] shrink-0" />
        </button>

        {onOpenSupport && (
          <button
            type="button"
            onClick={onOpenSupport}
            className="w-full min-h-[56px] px-5 py-3.5 rounded-2xl bg-[#0C101B]/95 border border-white/[0.08] hover:border-[#D6B87C]/30 flex items-center justify-between gap-4 text-left transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <MessageCircle className="w-4 h-4 text-[#E7CFA2] shrink-0" />
              <div>
                <div className="text-sm font-medium text-[#F4EFE6]">
                  {isEn ? 'Support Chat' : 'Чат поддержки'}
                </div>
                <div className="text-xs text-[#9B9488]">
                  {isEn ? 'Help with access, exceptions, or connection' : 'Помощь по доступу, исключениям и соединению'}
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-[#A8A095] shrink-0" />
          </button>
        )}

        {onOpenAmbassador && (
          <button
            type="button"
            onClick={onOpenAmbassador}
            className="w-full min-h-[56px] px-5 py-3.5 rounded-2xl bg-[#0C101B]/95 border border-white/[0.08] hover:border-[#D6B87C]/30 flex items-center justify-between gap-4 text-left transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <Sparkles className="w-4 h-4 text-[#C8B99B] shrink-0" />
              <div>
                <div className="text-sm font-medium text-[#F4EFE6]">
                  {isEn ? 'Partner program' : 'Программа амбассадоров'}
                </div>
                <div className="text-xs text-[#9B9488]">
                  {isEn ? 'Referral bonuses and partner terms' : 'Приглашения друзей и партнёрские условия'}
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-[#A8A095] shrink-0" />
          </button>
        )}

        <button
          type="button"
          onClick={() => setBayExpanded((v) => !v)}
          className="w-full min-h-[56px] px-5 py-3.5 rounded-2xl bg-[#0C101B]/95 border border-white/[0.08] hover:border-[#D6B87C]/30 flex items-center justify-between gap-4 text-left transition-colors cursor-pointer"
        >
          <div>
            <div className="text-sm font-medium text-[#F4EFE6]">
              {isEn ? 'Engineering & Service Bay' : 'Инженерный отсек'}
            </div>
            <div className="text-xs text-[#9B9488]">
              {isEn
                ? 'Protected diagnostics moved here from main screen'
                : 'Скрытая диагностика и управление каналом по динамическому ключу'}
            </div>
          </div>
          {bayExpanded ? (
            <ChevronUp className="w-5 h-5 text-[#A8A095] shrink-0" />
          ) : (
            <ChevronDown className="w-5 h-5 text-[#A8A095] shrink-0" />
          )}
        </button>

        {bayExpanded && (
          <EngineeringView
            lang={lang}
            protocolMode={protocolMode}
            onChangeProtocolMode={onChangeProtocolMode}
          />
        )}
      </div>

      {privacyOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Политика конфиденциальности"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPrivacyOpen(false);
          }}
        >
          <div className="w-full sm:max-w-md bg-[#0A0D16] border border-[#D6B87C]/25 rounded-t-3xl sm:rounded-3xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-luxury text-xl font-semibold text-[#F4EFE6]">
                {isEn ? 'Privacy & VpnService' : 'Приватность Pilgrim'}
              </h3>
              <button
                type="button"
                onClick={() => setPrivacyOpen(false)}
                aria-label="Закрыть"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#A8A095] hover:text-[#F4EFE6] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-2.5 text-xs text-[#C8C1B4] leading-relaxed">
              <p>
                Pilgrim использует системный Android <span className="font-mono">VpnService</span>{' '}
                исключительно для создания зашифрованного туннеля и защиты вашего интернет-трафика
                в открытых и сотовых сетях.
              </p>
              <p>
                Мы не ведём журнал посещённых сайтов, DNS-запросов или содержимого пакетов и не
                передаём данные третьим лицам.
              </p>
              <p className="text-[#9B9488]">
                По вопросам безопасности и удаления данных: vselin662@gmail.com
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPrivacyOpen(false)}
              className="w-full min-h-[44px] rounded-xl bg-[#D6B87C] hover:bg-[#E7CFA2] text-[#090B10] text-xs font-semibold cursor-pointer"
            >
              {isEn ? 'Close' : 'Понятно'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
