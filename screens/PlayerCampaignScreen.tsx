
import React, { useState, useEffect, useMemo } from 'react';
import { useLanguage } from '../contexts/LanguageContext';
import { CampaignSession, P2PMessage, ParticipantState, RPGData, EffectType } from '../types';
import { P2PService } from '../services/p2pService';
import LoadingSpinner from '../components/LoadingSpinner';
import BagIcon from '../components/icons/BagIcon';
import SparklesIcon from '../components/icons/SparklesIcon';
import PersonIcon from '../components/icons/PersonIcon';

// Simple Tab Component
const TabButton: React.FC<{ active: boolean; onClick: () => void; children: React.ReactNode }> = ({ active, onClick, children }) => (
    <button
        onClick={onClick}
        className={`flex-1 py-3 text-sm font-medium border-b-2 transition-colors ${
            active ? 'border-blue-500 text-white' : 'border-transparent text-slate-400 hover:text-slate-200'
        }`}
    >
        {children}
    </button>
);

// Stat Bar Component
const InteractiveResourceBar: React.FC<{
    label: string;
    colorClass: string;
    current: number;
    max: number;
    onUpdate: (value: number) => void;
}> = ({ label, colorClass, current, max, onUpdate }) => {
    return (
        <div className="bg-zinc-900 p-3 rounded-lg border border-zinc-800">
            <div className="flex justify-between items-center mb-2">
                <span className={`font-bold text-sm ${colorClass.replace('bg-', 'text-').replace('-500', '-400')}`}>{label}</span>
                <span className="text-slate-300 text-sm font-mono">{current} / {max}</span>
            </div>
            <div className="w-full bg-zinc-800 rounded-full h-2 mb-3">
                <div className={`${colorClass} h-2 rounded-full transition-all duration-300`} style={{ width: `${Math.min(100, Math.max(0, (current / max) * 100))}%` }}></div>
            </div>
            <div className="flex justify-between gap-2">
                <button onClick={() => onUpdate(Math.max(0, current - 1))} className="flex-1 bg-zinc-800 hover:bg-zinc-700 text-slate-200 py-1 rounded text-sm">-</button>
                <button onClick={() => onUpdate(Math.min(max, current + 1))} className="flex-1 bg-zinc-800 hover:bg-zinc-700 text-slate-200 py-1 rounded text-sm">+</button>
            </div>
        </div>
    );
};

const PlayerCampaignScreen: React.FC<{ campaignId: string }> = ({ campaignId }) => {
    const { t } = useLanguage();
    const [status, setStatus] = useState<'ENTERING_NAME' | 'CONNECTING' | 'WAITING_FOR_HOST' | 'PLAYING' | 'ERROR'>('ENTERING_NAME');
    const [playerName, setPlayerName] = useState('');
    const [p2p, setP2p] = useState<P2PService | null>(null);
    const [session, setSession] = useState<CampaignSession | null>(null);
    const [gameData, setGameData] = useState<RPGData | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [activeTab, setActiveTab] = useState<'stats' | 'inventory' | 'actions'>('stats');
    const [diceResult, setDiceResult] = useState<string | null>(null);

    useEffect(() => {
        if (status === 'CONNECTING' && playerName) {
            const p2pService = new P2PService(campaignId);
            setP2p(p2pService);

            const unsubscribe = p2pService.onMessage((message: P2PMessage) => {
                if (message.type === 'HOST_WELCOME') {
                    setSession(message.payload.session);
                    setGameData(message.payload.rpgData);
                    setStatus('WAITING_FOR_HOST');
                } else if (message.type === 'HOST_GAME_START') {
                    setSession(message.payload.session);
                    setGameData(message.payload.rpgData);
                    setStatus('PLAYING');
                } else if (message.type === 'HOST_STATE_UPDATE') {
                    setSession(message.payload.session);
                }
            });

            p2pService.sendMessage({
                type: 'PLAYER_JOIN_REQUEST',
                payload: { playerId: p2pService.clientId, playerName }
            });

            return () => {
                unsubscribe();
                p2pService.close();
            };
        }
    }, [status, campaignId, playerName]);

    const myCharacter = useMemo(() => {
        if (!session || !p2p) return null;
        return session.participants.find(p => p.playerId === p2p.clientId);
    }, [session, p2p]);

    // Sync Logic
    const handleUpdateCharacter = (updates: Partial<ParticipantState>, logMessage?: string) => {
        if (!p2p || !myCharacter) return;
        
        // Optimistic Update (Optional, but session update usually comes fast from host in local p2p)
        // For now, rely on Host echo to prevent drift, or implement proper optimistic UI
        
        p2p.sendMessage({
            type: 'PLAYER_UPDATE_CHARACTER',
            payload: {
                playerId: p2p.clientId,
                characterId: myCharacter.id,
                updates,
                message: logMessage
            }
        });
    };

    const handleUseItem = (itemId: string) => {
        if (!myCharacter || !myCharacter.inventory || !gameData) return;
        
        const itemDef = gameData.items.find(i => i.id === itemId);
        const itemInInv = myCharacter.inventory.find(i => i.itemId === itemId);

        if (itemInInv && itemInInv.quantity > 0) {
            const updates: Partial<ParticipantState> = {};
            let logMsg = `${myCharacter.name} used ${itemDef?.name || 'an item'}.`;

            // 1. Decrease Quantity
            const newInventory = myCharacter.inventory.map(i => 
                i.itemId === itemId ? { ...i, quantity: i.quantity - 1 } : i
            ).filter(i => i.quantity > 0);
            updates.inventory = newInventory;

            // 2. Apply Basic Effects (Healing)
            if (itemDef && itemDef.effects) {
                let hpChange = 0;
                let mpChange = 0;
                
                itemDef.effects.forEach(eff => {
                     if (eff.type === EffectType.HEALING) {
                         // Simple parsing: "Restores 10 HP" -> 10. "2d4+2" -> just ignore complex dice for now or assume simple int
                         const amount = parseInt(eff.description.match(/\d+/)?.[0] || '0', 10);
                         if (eff.description.toLowerCase().includes('hp') || eff.description.toLowerCase().includes('health')) {
                             hpChange += amount;
                         }
                         if (eff.description.toLowerCase().includes('mp') || eff.description.toLowerCase().includes('mana')) {
                             mpChange += amount;
                         }
                     }
                });

                if (hpChange > 0) {
                    updates.hp = { ...myCharacter.hp, current: Math.min(myCharacter.hp.max, myCharacter.hp.current + hpChange) };
                    logMsg += ` Recovered ${hpChange} HP.`;
                }
                 if (mpChange > 0) {
                    updates.mp = { ...myCharacter.mp, current: Math.min(myCharacter.mp.max, myCharacter.mp.current + mpChange) };
                     logMsg += ` Recovered ${mpChange} MP.`;
                }
            }

            handleUpdateCharacter(updates, logMsg);
        }
    };

    const handleRollDice = (sides: number) => {
        const result = Math.floor(Math.random() * sides) + 1;
        setDiceResult(`d${sides}: ${result}`);
        
        if (p2p && myCharacter) {
            p2p.sendMessage({
                type: 'PLAYER_ACTION',
                payload: {
                    playerId: p2p.clientId,
                    characterId: myCharacter.id,
                    actionText: `rolled a d${sides} and got ${result}.`
                }
            });
        }
        
        // Clear result after animation time
        setTimeout(() => setDiceResult(null), 3000);
    };

    const handleJoin = () => {
        if (playerName.trim()) {
            setStatus('CONNECTING');
        }
    };

    if (status === 'ENTERING_NAME' || status === 'CONNECTING') {
        return (
            <div className="flex items-center justify-center h-screen bg-zinc-950 text-white">
                <div className="w-full max-w-sm p-8 bg-zinc-900 rounded-lg shadow-xl border border-zinc-800 text-center animate-fadeInUp">
                    <h1 className="text-2xl font-bold mb-4">{t('join_campaign')}</h1>
                    {status === 'ENTERING_NAME' ? (
                        <>
                            <p className="text-slate-400 mb-6">{t('enter_your_name')}</p>
                            <input
                                type="text"
                                value={playerName}
                                onChange={(e) => setPlayerName(e.target.value)}
                                onKeyDown={(e) => e.key === 'Enter' && handleJoin()}
                                placeholder={t('your_name')}
                                className="w-full bg-zinc-800 border border-zinc-700 rounded-md p-3 text-white focus:ring-2 focus:ring-blue-500 mb-4"
                                autoFocus
                            />
                            <button
                                onClick={handleJoin}
                                disabled={!playerName.trim()}
                                className="w-full px-6 py-3 bg-blue-600 text-white font-semibold rounded-md hover:bg-blue-700 transition-colors disabled:bg-zinc-700 disabled:cursor-not-allowed"
                            >
                                {t('join')}
                            </button>
                        </>
                    ) : (
                        <div className="flex flex-col items-center">
                            <LoadingSpinner />
                            <p className="mt-4 text-slate-400">{t('connecting')}</p>
                        </div>
                    )}
                </div>
            </div>
        );
    }
    
    if (status === 'WAITING_FOR_HOST') {
         return (
            <div className="flex items-center justify-center h-screen bg-zinc-950 text-white">
                <div className="w-full max-w-md p-8 bg-zinc-900 rounded-lg shadow-xl border border-zinc-800 text-center animate-fadeInUp">
                    <h1 className="text-2xl font-bold mb-4">{t('waiting_for_host_title')}</h1>
                    <p className="text-slate-400 mb-6">{t('waiting_for_host_desc', { campaignName: session?.name || 'the campaign' })}</p>
                    <LoadingSpinner />
                </div>
            </div>
        );
    }

    if (status === 'PLAYING' && myCharacter) {
        return (
            <div className="flex flex-col h-screen bg-zinc-950 text-white max-w-md mx-auto border-x border-zinc-800 shadow-2xl">
                {/* Header */}
                <div className="bg-zinc-900 p-4 border-b border-zinc-800 flex items-center gap-4">
                    <div className="w-14 h-14 rounded-full overflow-hidden bg-zinc-800 border border-zinc-700 flex-shrink-0">
                        {myCharacter.image ? (
                            <img src={myCharacter.image} alt={myCharacter.name} className="w-full h-full object-cover" />
                        ) : (
                            <PersonIcon className="w-full h-full text-slate-500 p-2" />
                        )}
                    </div>
                    <div className="flex-grow min-w-0">
                        <h1 className="text-lg font-bold truncate">{myCharacter.name}</h1>
                        <p className="text-xs text-slate-400">Lvl {myCharacter.level} {myCharacter.rpgClassName || t('classless')}</p>
                    </div>
                </div>

                {/* Tabs */}
                <div className="flex border-b border-zinc-800 bg-zinc-900/50">
                    <TabButton active={activeTab === 'stats'} onClick={() => setActiveTab('stats')}>Stats</TabButton>
                    <TabButton active={activeTab === 'inventory'} onClick={() => setActiveTab('inventory')}>Inventory</TabButton>
                    <TabButton active={activeTab === 'actions'} onClick={() => setActiveTab('actions')}>Actions</TabButton>
                </div>

                {/* Content */}
                <div className="flex-1 overflow-y-auto p-4 bg-zinc-950/50 relative">
                    {activeTab === 'stats' && (
                        <div className="space-y-4 animate-fadeIn">
                            <InteractiveResourceBar 
                                label="HP" colorClass="bg-red-500" 
                                current={myCharacter.hp.current} max={myCharacter.hp.max} 
                                onUpdate={(val) => handleUpdateCharacter({ hp: { ...myCharacter.hp, current: val } })} 
                            />
                            <InteractiveResourceBar 
                                label="MP" colorClass="bg-blue-500" 
                                current={myCharacter.mp.current} max={myCharacter.mp.max} 
                                onUpdate={(val) => handleUpdateCharacter({ mp: { ...myCharacter.mp, current: val } })} 
                            />
                            <InteractiveResourceBar 
                                label="SP" colorClass="bg-green-500" 
                                current={myCharacter.sp.current} max={myCharacter.sp.max} 
                                onUpdate={(val) => handleUpdateCharacter({ sp: { ...myCharacter.sp, current: val } })} 
                            />
                        </div>
                    )}

                    {activeTab === 'inventory' && (
                        <div className="space-y-2 animate-fadeIn">
                            {myCharacter.inventory && myCharacter.inventory.length > 0 ? (
                                myCharacter.inventory.map((item, idx) => {
                                    const def = gameData?.items.find(i => i.id === item.itemId);
                                    return (
                                        <div key={idx} className="bg-zinc-900 p-3 rounded-md border border-zinc-800 flex justify-between items-center">
                                            <div className="flex items-center gap-3 min-w-0">
                                                <BagIcon className="w-5 h-5 text-slate-500 flex-shrink-0" />
                                                <div className="min-w-0">
                                                    <p className="font-medium text-sm truncate">{def?.name || 'Unknown Item'}</p>
                                                    <p className="text-xs text-slate-500">Qty: {item.quantity}</p>
                                                </div>
                                            </div>
                                            <button 
                                                onClick={() => handleUseItem(item.itemId)}
                                                className="px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-xs rounded-md transition-colors"
                                            >
                                                Use
                                            </button>
                                        </div>
                                    );
                                })
                            ) : (
                                <div className="text-center py-10 text-slate-500">Inventory is empty</div>
                            )}
                        </div>
                    )}

                    {activeTab === 'actions' && (
                        <div className="animate-fadeIn">
                            <h3 className="text-slate-400 text-sm font-bold mb-3 uppercase tracking-wider">Dice Roller</h3>
                            <div className="grid grid-cols-3 gap-3">
                                {[4, 6, 8, 10, 12, 20].map(sides => (
                                    <button 
                                        key={sides} 
                                        onClick={() => handleRollDice(sides)}
                                        className="bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 rounded-lg p-4 flex flex-col items-center transition-all active:scale-95"
                                    >
                                        <span className="text-lg font-bold text-white">d{sides}</span>
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* Floating Dice Result Toast */}
                    {diceResult && (
                        <div className="absolute bottom-8 left-1/2 transform -translate-x-1/2 bg-blue-600 text-white px-6 py-2 rounded-full shadow-lg animate-bounce font-bold">
                            {diceResult}
                        </div>
                    )}
                </div>
            </div>
        );
    }

    return <div className="flex items-center justify-center h-screen bg-zinc-950 text-white">{error || 'Connecting or Waiting for Campaign...'}</div>;
};

export default PlayerCampaignScreen;
