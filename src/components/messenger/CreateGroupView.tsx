import { useState } from 'react';
import { ArrowLeft, Check, Lock, Users } from 'lucide-react';
import { MINISTRY_BY_ID } from '../../data/messengerData';
import type { MessengerMember } from '../../types/messenger';

interface CreateGroupViewProps {
  members: MessengerMember[];
  onCancel: () => void;
  onCreateGroup: (input: {
    title: string;
    description: string;
    interestTopic: string;
    isClosedCouncil: boolean;
    selectedMemberIds: string[];
  }) => void;
}

const INTEREST_TOPICS = [
  'Изучение Библии',
  'Молитвенная группа',
  'Семья и дети',
  'Прославление и медиа',
  'Милосердие и помощь',
  'Строительство храмов',
];

export function CreateGroupView({
  members,
  onCancel,
  onCreateGroup,
}: CreateGroupViewProps) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [interestTopic, setInterestTopic] = useState(INTEREST_TOPICS[0]);
  const [isClosedCouncil, setIsClosedCouncil] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [errorText, setErrorText] = useState<string | null>(null);

  const activeMembers = members.filter((m) => !m.isBlocked && m.trustStatus === 'ACTIVE');

  const toggleMember = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSubmit = () => {
    const cleanTitle = title.trim();
    if (cleanTitle.length < 3) {
      setErrorText('Введите понятное название группы (минимум 3 символа).');
      return;
    }
    setErrorText(null);
    onCreateGroup({
      title: cleanTitle,
      description:
        description.trim() ||
        `Сообщество по теме «${interestTopic}» с шифрованием канала SLN-3.`,
      interestTopic,
      isClosedCouncil,
      selectedMemberIds: selectedIds,
    });
  };

  return (
    <div className="flex flex-col h-full bg-[#07090F]">
      {/* Sticky Top Bar */}
      <header className="h-14 sm:h-16 px-4 bg-[#0D1018] border-b border-[#D4AF37]/25 flex items-center justify-between gap-3 shrink-0">
        <button
          type="button"
          onClick={onCancel}
          className="min-h-[44px] px-3 -ml-2 rounded-xl text-[#E5C158] hover:bg-white/[0.04] inline-flex items-center gap-2 text-sm font-medium cursor-pointer"
        >
          <ArrowLeft className="w-5 h-5 shrink-0" />
          <span>Назад</span>
        </button>

        <h1 className="font-luxury text-xl sm:text-2xl font-semibold text-[#F5F2EB] truncate">
          Новая группа
        </h1>

        <div className="w-16" aria-hidden="true" />
      </header>

      {/* Content */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5">
        <div className="max-w-2xl mx-auto space-y-6 pb-8">
          <div className="space-y-2">
            <label htmlFor="new-group-title" className="block text-sm font-medium text-[#F5F2EB]">
              Название группы
            </label>
            <input
              id="new-group-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Например, Молодёжь Москвы · Домашнее чтение"
              className="w-full min-h-[48px] px-4 rounded-2xl bg-[#12141C] border border-[#D4AF37]/25 focus:border-[#D4AF37] text-[15px] text-[#F5F2EB] outline-none"
            />
          </div>

          <div className="space-y-2.5">
            <span className="block text-sm font-medium text-[#F5F2EB]">
              Направление и интерес
            </span>
            <div className="flex flex-wrap gap-2">
              {INTEREST_TOPICS.map((topic) => {
                const active = interestTopic === topic;
                return (
                  <button
                    key={topic}
                    type="button"
                    onClick={() => setInterestTopic(topic)}
                    className={`min-h-[42px] px-4 py-2 rounded-xl text-xs sm:text-sm font-medium cursor-pointer transition-colors ${
                      active
                        ? 'bg-[#D4AF37] text-[#07090F] font-semibold'
                        : 'bg-[#12141C] border border-[#D4AF37]/20 text-[#DDD4C4] hover:border-[#D4AF37]/50'
                    }`}
                  >
                    {topic}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <label htmlFor="new-group-desc" className="block text-sm font-medium text-[#F5F2EB]">
              Краткое описание (необязательно)
            </label>
            <textarea
              id="new-group-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="О чём общение, расписание встреч или молитвенные нужды..."
              className="w-full p-4 rounded-2xl bg-[#12141C] border border-[#D4AF37]/25 focus:border-[#D4AF37] text-[15px] text-[#F5F2EB] outline-none resize-none"
            />
          </div>

          {/* Access Mode */}
          <div className="space-y-2.5">
            <span className="block text-sm font-medium text-[#F5F2EB]">
              Режим доступа
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setIsClosedCouncil(false)}
                className={`p-4 rounded-2xl border text-left space-y-1.5 cursor-pointer transition-colors ${
                  !isClosedCouncil
                    ? 'bg-[#D4AF37]/15 border-[#D4AF37]'
                    : 'bg-[#12141C] border-[#D4AF37]/20 hover:border-[#D4AF37]/45'
                }`}
              >
                <div className="flex items-center gap-2 text-sm font-semibold text-[#F5F2EB]">
                  <Users className="w-4 h-4 text-[#E5C158]" />
                  <span>Открытая по интересам</span>
                </div>
                <p className="text-xs text-[#A8A095] leading-relaxed">
                  Верующие с подтверждённым профилем могут свободно присоединиться из каталога групп.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setIsClosedCouncil(true)}
                className={`p-4 rounded-2xl border text-left space-y-1.5 cursor-pointer transition-colors ${
                  isClosedCouncil
                    ? 'bg-[#D4AF37]/15 border-[#D4AF37]'
                    : 'bg-[#12141C] border-[#D4AF37]/20 hover:border-[#D4AF37]/45'
                }`}
              >
                <div className="flex items-center gap-2 text-sm font-semibold text-[#F5F2EB]">
                  <Lock className="w-4 h-4 text-[#E5C158]" />
                  <span>Закрытый совет (кворум 10)</span>
                </div>
                <p className="text-xs text-[#A8A095] leading-relaxed">
                  Новые гости входят только после 10 одобрений участников совета.
                </p>
              </button>
            </div>
          </div>

          {/* Invite Members */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-[#F5F2EB]">
                Пригласить братьев и сестёр
              </span>
              <span className="text-xs text-[#E5C158] tabular-nums">
                Выбрано: {selectedIds.length}
              </span>
            </div>

            <div className="bg-[#12141C] border border-[#D4AF37]/20 rounded-2xl divide-y divide-white/[0.06]">
              {activeMembers.map((member) => {
                const picked = selectedIds.includes(member.userId);
                return (
                  <button
                    key={member.userId}
                    type="button"
                    onClick={() => toggleMember(member.userId)}
                    className="w-full min-h-[58px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-white/[0.02] cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-[15px] font-medium text-[#F5F2EB] truncate">
                        {member.firstName} {member.lastName}
                      </div>
                      <div className="text-xs text-[#9B9488] truncate">
                        {MINISTRY_BY_ID[member.ministryId]?.title} · {member.city}
                      </div>
                    </div>
                    <span
                      className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                        picked
                          ? 'bg-[#D4AF37] text-[#07090F]'
                          : 'bg-[#07090F] border border-white/[0.15]'
                      }`}
                    >
                      {picked && <Check className="w-4 h-4" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {errorText && (
            <p className="text-xs text-rose-300 bg-rose-950/35 border border-rose-500/30 rounded-xl px-4 py-3">
              {errorText}
            </p>
          )}

          <button
            type="button"
            onClick={handleSubmit}
            className="w-full min-h-[52px] rounded-2xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#07090F] text-sm font-semibold cursor-pointer transition-colors"
          >
            Создать группу и открыть чат
          </button>
        </div>
      </div>
    </div>
  );
}
