import React from 'react';
import { Item, Gear, Weapon } from '../types';
import { useLanguage } from '../contexts/LanguageContext';
import XIcon from './icons/XIcon';

type ModalItem = Item | Gear | Weapon;

interface ItemDetailModalProps {
  item: ModalItem;
  onClose: () => void;
}

const ItemDetailModal: React.FC<ItemDetailModalProps> = ({ item, onClose }) => {
  const { t } = useLanguage();

  const renderItemStats = () => {
    if (!item) return null;

    if ('damage' in item) { // Weapon
      return <p className="text-sm text-slate-400">{t('damage')}: <span className="font-semibold text-slate-200">{item.damage}</span></p>;
    }
    if ('slot' in item) { // Gear
      return (
          <div className="text-sm text-slate-400">
              <span>{t('slot')}: <span className="font-semibold text-slate-200">{item.slot}</span></span>
              <span className="mx-2">|</span>
              <span>{t('armor_value')}: <span className="font-semibold text-slate-200">{item.armorValue}</span></span>
          </div>
      );
    }
    if ('effects' in item && item.effects.length > 0) { // Item
      return (
        <div>
          <h4 className="text-sm font-semibold text-slate-300 mb-1">{t('effects')}:</h4>
          <ul className="list-disc list-inside text-xs text-slate-400 space-y-1">
            {item.effects.map((effect, index) => (
              <li key={index}><strong>{t(`effect_type_${effect.type.toLowerCase()}`)}:</strong> {effect.description}</li>
            ))}
          </ul>
        </div>
      );
    }
    return null;
  };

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

        {item.image && (
          <img src={item.image} alt={item.name} className="w-full h-64 object-cover rounded-md mb-4" />
        )}
        
        <div className="space-y-2">
          <h3 className="text-2xl font-bold text-blue-400 leading-tight">{item.name}</h3>
          <p className="text-sm text-slate-500 font-semibold uppercase tracking-wider">{item.type}</p>
          <div className="pt-2">{renderItemStats()}</div>
          {item.description && 
            <p className="text-sm text-slate-300 mt-2 pt-2 border-t border-zinc-800 whitespace-pre-wrap max-h-48 overflow-y-auto">
              {item.description}
            </p>
          }
        </div>
      </div>
    </div>
  );
};

export default ItemDetailModal;
