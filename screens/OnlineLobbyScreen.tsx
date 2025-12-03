
import React, { useState, useEffect, useCallback } from 'react';
import { CampaignSession, RPGData, OnlinePlayer, P2PMessage, ParticipantState } from '../types';
import { P2PService } from '../services/p2pService';
import { useLanguage } from '../contexts/LanguageContext';
import LinkIcon from '../components/icons/LinkIcon';
import ClipboardIcon from '../components/icons/ClipboardIcon';
import UsersIcon from '../components/icons/UsersIcon';

interface OnlineLobbyScreenProps {
    rpgData: RPGData;
    campaign: CampaignSession;
    onStart: (session: CampaignSession) => void;
    onExit: () => void;
    updateCampaign: (session: CampaignSession) => void;
}

const OnlineLobbyScreen: React.FC<OnlineLobbyScreenProps> = ({ rpgData, campaign, onStart, onExit, updateCampaign }) => {
    const { t } = useLanguage();
    const [p2p, setP2p] = useState<P2PService | null>(null);
    const [players, setPlayers] = useState<OnlinePlayer[]>([]);
    const [characterAssignments, setCharacterAssignments] = useState<{ [playerId: string]: string }>({});
    const [inviteLink, setInviteLink] = useState('');
    const [copied, setCopied] = useState(false);

    useEffect(() => {
        const link = `${window.location.origin}${window.location.pathname}?campaignId=${campaign.id}`;
        setInviteLink(link);

        const p2pService = new P2PService(campaign.id);
        setP2p(p2pService);

        const unsubscribe = p2pService.onMessage((message: P2PMessage) => {
            if (message.type === 'PLAYER_JOIN_REQUEST') {
                const newPlayer = message.payload;
                setPlayers(prev => {
                    if (prev.some(p => p.id === newPlayer.playerId)) return prev;
                    const updatedPlayers = [...prev, { id: newPlayer.playerId, name: newPlayer.playerName }];
                    
                    // Welcome the new player - Pass RPG Data
                    p2pService.sendMessage({ type: 'HOST_WELCOME', payload: { session: campaign, rpgData: rpgData } });
                    
                    return updatedPlayers;
                });
            }
        });

        return () => {
            unsubscribe();
            p2pService.close();
        };
    }, [campaign, rpgData]);
    
    const handleAssignCharacter = (playerId: string, characterId: string) => {
        setCharacterAssignments(prev => ({ ...prev, [playerId]: characterId }));
    };

    const handleStartGame = () => {
        if (!p2p) return;

        const finalParticipants = campaign.participants.map(p => {
            const assignedPlayerId = Object.keys(characterAssignments).find(
                playerId => characterAssignments[playerId] === p.id
            );
            return { ...p, playerId: assignedPlayerId || undefined };
        });

        const finalSession: CampaignSession = {
            ...campaign,
            participants: finalParticipants,
            onlinePlayers: players
        };
        
        updateCampaign(finalSession);
        
        // Pass RPG Data on Start
        p2p.sendMessage({ type: 'HOST_GAME_START', payload: { session: finalSession, rpgData: rpgData } });
        onStart(finalSession);
    };

    const copyLink = () => {
        navigator.clipboard.writeText(inviteLink).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        });
    };
    
    const unassignedCharacters = campaign.participants.filter(
        p => !Object.values(characterAssignments).includes(p.id)
    );

    return (
        <div className="max-w-4xl mx-auto w-full animate-fadeInUp">
            <h1 className="text-3xl font-bold text-white mb-2">{t('online_campaign_lobby')}</h1>
            <p className="text-slate-400 mb-6">{t('online_lobby_subtitle', { campaignName: campaign.name })}</p>

            <div className="space-y-6">
                <div className="bg-zinc-900/50 p-6 rounded-lg border border-zinc-800">
                    <h2 className="text-lg font-semibold text-slate-200 mb-3 flex items-center gap-2">
                        <LinkIcon className="w-5 h-5" /> {t('invite_players')}
                    </h2>
                    <p className="text-sm text-slate-400 mb-3">{t('invite_link_desc')}</p>
                    <div className="flex space-x-2">
                        <input
                            type="text"
                            readOnly
                            value={inviteLink}
                            className="flex-1 bg-zinc-800 border border-zinc-700 rounded-md p-2 text-slate-300 text-sm"
                        />
                        <button onClick={copyLink} className="px-4 py-2 bg-blue-600 text-white font-semibold rounded-md hover:bg-blue-700 transition-colors flex items-center gap-2">
                            <ClipboardIcon className="w-4 h-4" />
                            {copied ? t('copied') : t('copy')}
                        </button>
                    </div>
                    <p className="text-xs text-yellow-500 mt-2">Note: Current Multiplayer works via Browser Channels. Players must be on the same device (different tabs) or network setup that supports BroadcastChannel bridging.</p>
                </div>

                <div className="bg-zinc-900/50 p-6 rounded-lg border border-zinc-800">
                    <h2 className="text-lg font-semibold text-slate-200 mb-4 flex items-center gap-2">
                       <UsersIcon className="w-5 h-5" /> {t('player_assignments')} ({players.length})
                    </h2>
                    <div className="space-y-3">
                        {players.length > 0 ? players.map(player => (
                            <div key={player.id} className="flex items-center justify-between bg-zinc-800/60 p-3 rounded-md">
                                <span className="font-medium text-slate-200">{player.name}</span>
                                <select 
                                    value={characterAssignments[player.id] || ''} 
                                    onChange={(e) => handleAssignCharacter(player.id, e.target.value)}
                                    className="bg-zinc-700 border border-zinc-600 rounded-md p-1.5 text-sm text-white"
                                >
                                    <option value="">{t('assign_character')}</option>
                                    {characterAssignments[player.id] && 
                                        !unassignedCharacters.some(c => c.id === characterAssignments[player.id]) &&
                                        <option value={characterAssignments[player.id]}>
                                            {campaign.participants.find(p => p.id === characterAssignments[player.id])?.name}
                                        </option>
                                    }
                                    {unassignedCharacters.map(char => (
                                        <option key={char.id} value={char.id}>{char.name}</option>
                                    ))}
                                </select>
                            </div>
                        )) : (
                            <p className="text-sm text-slate-500 text-center py-4">{t('waiting_for_players')}</p>
                        )}
                    </div>
                </div>

                <div className="flex justify-between items-center pt-4">
                    <button onClick={onExit} className="px-5 py-2 bg-zinc-700 text-white font-semibold rounded-md hover:bg-zinc-600 transition-colors">{t('cancel')}</button>
                    <button onClick={handleStartGame} disabled={players.length === 0} className="px-8 py-3 bg-green-600 text-white font-bold rounded-md hover:bg-green-700 transition-transform transform hover:-translate-y-0.5 active:scale-95 disabled:bg-zinc-700 disabled:cursor-not-allowed">
                        {t('start_game_for_all')}
                    </button>
                </div>
            </div>
        </div>
    );
};

export default OnlineLobbyScreen;
