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
    <div className="flex flex-col h-full bg-[#080A0F]">
      {/* Clean Telegram-style Header */}
      <header className="h-14 px-4 bg-[#0D1017] border-b border-white/[0.07] flex items-center justify-between gap-3 shrink-0">
        <button
          type="button"
          onClick={onCancel}
          className="min-h-[42px] px-2 -ml-2 rounded-lg text-[#C9A84C] hover:bg-white/[0.04] inline-flex items-center gap-1.5 text-sm font-medium cursor-pointer"
        >
          <ArrowLeft className="w-5 h-5 shrink-0" />
          <span>Назад</span>
        </button>

        <h1 className="text-[17px] font-semibold text-[#F5F2EB] truncate">
          Новая группа
        </h1>

        <button
          type="button"
          onClick={handleSubmit}
          className="min-h-[40px] px-2 text-sm font-semibold text-[#E5C158] hover:text-[#FFF3D6] cursor-pointer"
        >
          Готово
        </button>
      </header>

      {/* Content */}
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-2xl mx-auto pb-10">
          {/* Group Name & Description */}
          <div className="px-4 sm:px-6 py-4 space-y-4 border-b border-white/[0.06]">
            <div className="space-y-1.5">
              <label htmlFor="new-group-title" className="block text-xs font-medium text-[#8C8881]">
                Название группы
              </label>
              <input
                id="new-group-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Например, Молодёжь Москвы · Домашнее чтение"
                className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#111520] border border-white/[0.08] focus:border-[#D4AF37]/60 text-[15px] text-[#F5F2EB] outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="new-group-desc" className="block text-xs font-medium text-[#8C8881]">
                Описание (необязательно)
              </label>
              <textarea
                id="new-group-desc"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="О чём общение или расписание встреч..."
                className="w-full p-3.5 rounded-xl bg-[#111520] border border-white/[0.08] focus:border-[#D4AF37]/60 text-[15px] text-[#F5F2EB] outline-none resize-none"
              />
            </div>
          </div>

          {/* Direction / Topic */}
          <div className="px-4 sm:px-6 py-4 space-y-2.5 border-b border-white/[0.06]">
            <span className="block text-xs font-medium uppercase tracking-[0.08em] text-[#8C8881]">
              Направление
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {INTEREST_TOPICS.map((topic) => {
                const active = interestTopic === topic;
                return (
                  <button
                    key={topic}
                    type="button"
                    onClick={() => setInterestTopic(topic)}
                    className={`min-h-[42px] px-3 py-2 rounded-xl text-xs font-medium text-left cursor-pointer transition-colors border ${
                      active
                        ? 'bg-[#D4AF37]/14 border-[#D4AF37]/60 text-[#E5C158]'
                        : 'bg-[#0E121B] border-white/[0.07] text-[#CFC7B7] hover:border-white/[0.15]'
                    }`}
                  >
                    {topic}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Access Mode */}
          <div className="px-4 sm:px-6 py-4 space-y-2.5 border-b border-white/[0.06]">
            <span className="block text-xs font-medium uppercase tracking-[0.08em] text-[#8C8881]">
              Тип группы
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setIsClosedCouncil(false)}
                className={`p-3.5 rounded-xl border text-left space-y-1 cursor-pointer transition-colors ${
                  !isClosedCouncil
                    ? 'bg-[#D4AF37]/12 border-[#D4AF37]/60'
                    : 'bg-[#0E121B] border-white/[0.07]'
                }`}
              >
                <div className="flex items-center gap-2 text-sm font-semibold text-[#F5F2EB]">
                  <Users className="w-4 h-4 text-[#C9A84C]" />
                  <span>Открытая по интересам</span>
                </div>
                <p className="text-xs text-[#8C8881] leading-relaxed">
                  Верующие с подтверждённым профилем вступают свободно.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setIsClosedCouncil(true)}
                className={`p-3.5 rounded-xl border text-left space-y-1 cursor-pointer transition-colors ${
                  isClosedCouncil
                    ? 'bg-[#D4AF37]/12 border-[#D4AF37]/60'
                    : 'bg-[#0E121B] border-white/[0.07]'
                }`}
              >
                <div className="flex items-center gap-2 text-sm font-semibold text-[#F5F2EB]">
                  <Lock className="w-4 h-4 text-[#C9A84C]" />
                  <span>Закрытый совет (кворум 10)</span>
                </div>
                <p className="text-xs text-[#8C8881] leading-relaxed">
                  Гости входят после 10 одобрений участников совета.
                </p>
              </button>
            </div>
          </div>

          {/* Invite Members (Edge-to-edge hairline rows) */}
          <div className="pt-4">
            <div className="px-4 sm:px-6 pb-2 flex items-center justify-between">
              <span className="text-xs font-medium uppercase tracking-[0.08em] text-[#8C8881]">
                Участники
              </span>
              <span className="text-xs text-[#C9A84C] tabular-nums">
                Выбрано: {selectedIds.length}
              </span>
            </div>

            <div className="divide-y divide-white/[0.06] border-y border-white/[0.06]">
              {activeMembers.map((member) => {
                const picked = selectedIds.includes(member.userId);
                return (
                  <button
                    key={member.userId}
                    type="button"
                    onClick={() => toggleMember(member.userId)}
                    className="w-full min-h-[58px] px-4 sm:px-6 py-3 flex items-center justify-between gap-3 text-left hover:bg-white/[0.02] cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-[15px] font-medium text-[#F5F2EB] truncate">
                        {member.firstName} {member.lastName}
                      </div>
                      <div className="text-xs text-[#8C8881] truncate">
                        {MINISTRY_BY_ID[member.ministryId]?.title} · {member.city}
                      </div>
                    </div>
                    <span
                      className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 transition-colors ${
                        picked
                          ? 'bg-[#D4AF37] text-[#080A0F]'
                          : 'bg-transparent border border-white/[0.22]'
                      }`}
                    >
                      {picked && <Check className="w-3.5 h-3.5" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {errorText && (
            <p className="mx-4 sm:mx-6 mt-4 text-xs text-rose-300">{errorText}</p>
          )}

          <div className="px-4 sm:px-6 pt-5">
            <button
              type="button"
              onClick={handleSubmit}
              className="w-full min-h-[48px] rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#080A0F] text-sm font-semibold cursor-pointer transition-colors"
            >
              Создать группу
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
