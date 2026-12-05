import { type ChangeEvent, useState } from 'react';
import { Music, Upload, X } from 'lucide-react';
import type { BelieverProfile, WorshipRelease } from '../../types/messenger';

interface ReleaseUploadModalProps {
  open: boolean;
  profile: BelieverProfile;
  churchName: string;
  onClose: () => void;
  onSubmitRelease: (release: WorshipRelease) => void;
}

function formatSec(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function ReleaseUploadModal({
  open,
  profile,
  churchName,
  onClose,
  onSubmitRelease,
}: ReleaseUploadModalProps) {
  const [title, setTitle] = useState('');
  const [keyLabel, setKeyLabel] = useState('');
  const [description, setDescription] = useState('');
  const [fileName, setFileName] = useState('');
  const [audioDataUrl, setAudioDataUrl] = useState('');
  const [durationSec, setDurationSec] = useState(0);
  const [durationLabel, setDurationLabel] = useState('00:00');
  const [errorText, setErrorText] = useState<string | null>(null);
  const [isReading, setIsReading] = useState(false);

  if (!open) return null;

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorText(null);
    setIsReading(true);
    setFileName(file.name);

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      setAudioDataUrl(dataUrl);
      if (!title.trim()) {
        setTitle(file.name.replace(/\.[^/.]+$/, ''));
      }

      const audio = new Audio(dataUrl);
      audio.onloadedmetadata = () => {
        const dur = Number.isFinite(audio.duration) ? Math.round(audio.duration) : 0;
        setDurationSec(dur);
        setDurationLabel(dur > 0 ? formatSec(dur) : 'MP3');
        setIsReading(false);
      };
      audio.onerror = () => {
        setDurationSec(0);
        setDurationLabel('MP3');
        setIsReading(false);
      };
    };
    reader.onerror = () => {
      setErrorText('Не удалось прочитать аудиофайл.');
      setIsReading(false);
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = () => {
    if (profile.ministryId !== 'worship') {
      setErrorText('Загружать релизы могут только служители команды прославления.');
      return;
    }
    if (!title.trim()) {
      setErrorText('Укажите название композиции.');
      return;
    }
    if (!audioDataUrl) {
      setErrorText('Выберите аудиофайл (MP3) с вашего устройства.');
      return;
    }

    const release: WorshipRelease = {
      id: `rel-${Date.now().toString(36)}`,
      title: title.trim(),
      authorId: profile.userId,
      authorName: `${profile.firstName} ${profile.lastName}`,
      authorAvatarUrl: profile.avatarDataUrl,
      churchName,
      keyLabel: keyLabel.trim() || undefined,
      description: description.trim() || undefined,
      fileName: fileName || `${title.trim()}.mp3`,
      audioDataUrl,
      durationLabel,
      durationSec,
      status: 'pending_moderation',
      rewardRub: 0,
      donationsRubTotal: 0,
      createdAt: new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }),
    };

    onSubmitRelease(release);
    setTitle('');
    setKeyLabel('');
    setDescription('');
    setFileName('');
    setAudioDataUrl('');
    setDurationSec(0);
    setDurationLabel('00:00');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[95] bg-black/82 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Разместить релиз прославления"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md bg-[#0D1017] border border-white/[0.1] rounded-t-3xl sm:rounded-2xl p-5 space-y-4 max-h-[90vh] overflow-y-auto shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-white/[0.07] pb-3.5">
          <div className="flex items-center gap-3">
            <Music className="w-5 h-5 text-[#C9A84C] shrink-0" />
            <div>
              <h2 className="text-lg font-semibold text-[#F5F2EB]">
                Разместить MP3-релиз
              </h2>
              <p className="text-xs text-[#8C8881]">
                Только для служения прославления · Проверка модерацией
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть окно загрузки"
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-full text-[#8C8881] hover:text-[#F5F2EB] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-3">
          <label className="block border border-dashed border-[#D4AF37]/40 hover:border-[#D4AF37] rounded-xl p-4 text-center cursor-pointer transition-colors bg-[#111520]">
            <Upload className="w-6 h-6 text-[#C9A84C] mx-auto mb-1.5" />
            <div className="text-sm font-medium text-[#F5F2EB]">
              {fileName ? fileName : 'Выбрать MP3 / аудиофайл'}
            </div>
            <div className="text-xs text-[#8C8881] mt-0.5">
              {isReading
                ? 'Чтение аудиодорожки...'
                : durationLabel !== '00:00'
                  ? `Длительность: ${durationLabel}`
                  : 'Форматы: MP3, WAV, M4A'}
            </div>
            <input
              type="file"
              accept=".mp3,audio/*"
              onChange={handleFileChange}
              className="sr-only"
            />
          </label>

          <div className="space-y-1.5">
            <label htmlFor="rel-title" className="text-xs font-medium text-[#8C8881]">
              Название песни *
            </label>
            <input
              id="rel-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Название композиции"
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#131723] border border-white/[0.08] focus:border-[#D4AF37]/60 text-sm text-[#F5F2EB] outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="rel-key" className="text-xs font-medium text-[#8C8881]">
              Тональность или темп (необязательно)
            </label>
            <input
              id="rel-key"
              type="text"
              value={keyLabel}
              onChange={(e) => setKeyLabel(e.target.value)}
              placeholder="Например: Am · 72 BPM"
              className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#131723] border border-white/[0.08] text-sm text-[#F5F2EB] outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="rel-desc" className="text-xs font-medium text-[#8C8881]">
              История песни и слова для слушателей
            </label>
            <textarea
              id="rel-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Краткое свидетельство или на что собирается поддержка проекта..."
              className="w-full p-3.5 rounded-xl bg-[#131723] border border-white/[0.08] text-sm text-[#F5F2EB] outline-none resize-none"
            />
          </div>
        </div>

        <p className="text-xs text-[#8C8881] leading-relaxed">
          После отправки песня уйдёт на проверку модерации. После одобрения она появится в MP3-плеере у всех участников, а вам начислится вознаграждение в рублях.
        </p>

        {errorText && <p className="text-xs text-rose-300">{errorText}</p>}

        <button
          type="button"
          disabled={isReading}
          onClick={handleSubmit}
          className="w-full min-h-[46px] rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] disabled:opacity-50 text-[#080A0F] text-sm font-semibold cursor-pointer transition-colors"
        >
          Отправить на модерацию
        </button>
      </div>
    </div>
  );
}
