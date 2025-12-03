import React from 'react';
import { Spell } from '../types';
import { useLanguage } from '../contexts/LanguageContext';
import XIcon from './icons/XIcon';
import SparklesIcon from './icons/SparklesIcon';

interface SpellDetailModalProps {
  spell: Spell;
  onClose: () => void;
}

const SpellDetailModal: React.FC<SpellDetailModalProps> = ({ spell, onClose }) => {
  const { t } = useLanguage();

  return (
    <div 
      className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4 animate-fadeIn"
      onClick={onClose}
      aria-modal="true"
      role="dialog"
    >
      <div 
        className="bg-zinc-900 p-6 rounded-lg shadow-xl w-full max-w-lg border border-zinc-800 animate-fadeInScaleUp relative"
        onClick={e => e.stopPropagation()}
      >
        <button 
          onClick={onClose}
          className="absolute top-3 right-3 p-1.5 bg-zinc-800 rounded-full text-slate-400 hover:bg-zinc-700 hover:text-white transition-colors z-10"
          aria-label={t('cancel')}
        >
          <XIcon className="w-5 h-5" />
        </button>

        <div className="flex items-start gap-4">
            <div className="flex-shrink-0 w-24 h-24 bg-zinc-800 rounded-md flex items-center justify-center overflow-hidden border border-zinc-700">
                {spell.image ? (
                    <img src={spell.image} alt={spell.name} className="w-full h-full object-cover" />
                ) : (
                    <SparklesIcon className="w-12 h-12 text-purple-400" />
                )}
            </div>
            <div className="flex-grow">
                <h3 className="text-2xl font-bold text-blue-400 leading-tight">{spell.name}</h3>
                <p className="text-sm text-slate-400 font-semibold">{t(`spell_school_${spell.school.toLowerCase()}`)} | <span className="text-slate-300">{spell.level > 0 ? `${t('level')} ${spell.level}` : t('cantrip')}</span></p>
                <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
                    <div>
                        <p className="font-semibold text-slate-400">{t('mana_cost')}</p>
                        <p className="text-slate-200">{spell.manaCost}</p>
                    </div>
                     <div>
                        <p className="font-semibold text-slate-400">{t('range')}</p>
                        <p className="text-slate-200">{spell.range}</p>
                    </div>
                </div>
            </div>
        </div>
        
        <div className="mt-4 pt-4 border-t border-zinc-800">
            <h4 className="text-sm font-semibold text-slate-300 mb-1">{t('effect')}:</h4>
             <p className="text-sm text-slate-300 whitespace-pre-wrap max-h-48 overflow-y-auto pr-2">{spell.effect}</p>
        </div>
      </div>
    </div>
  );
};

export default SpellDetailModal;