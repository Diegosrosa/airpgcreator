





import React, { useState, useRef, useEffect, useMemo } from 'react';
import { GoogleGenAI, Chat, FunctionDeclaration, Type } from '@google/genai';
import { RPGData, Message, Character, CampaignSession, ParticipantState, OnlinePlayer, P2PMessage } from '../types';
import LoadingSpinner from '../components/LoadingSpinner';
import MagicIcon from '../components/icons/MagicIcon';
import PersonIcon from '../components/icons/PersonIcon';
import { useLanguage } from '../contexts/LanguageContext';
import { generateImage } from '../services/geminiService';
import XIcon from '../components/icons/XIcon';
import DeletionModal from '../components/DeletionModal';
import TrashIcon from '../components/icons/TrashIcon';
import ArrowLeftIcon from '../components/icons/ArrowLeftIcon';
import { P2PService } from '../services/p2pService';
import OnlineLobbyScreen from './OnlineLobbyScreen';


const ai = new GoogleGenAI({ apiKey: process.env.API_KEY! });

const generateSceneImageTool: FunctionDeclaration = {
  name: 'generateSceneImage',
  description: 'Generates an image of the current scene, character, or object to visually represent it for the players. Use this for key moments, dramatic scenes, or important locations to enhance the storytelling.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      description: {
        type: Type.STRING,
        description: 'A detailed, descriptive prompt for the image generation model. Describe the scene as if you were painting a picture. For example: "A colossal red dragon sleeping on a mountain of gold coins in a dark, cavernous lair."',
      },
    },
    required: ['description'],
  },
};

const generateDramaticVideoTool: FunctionDeclaration = {
  name: 'generateDramaticVideo',
  description: 'Generates a short cinematic video for the MOST critical moments in the campaign. Use this sparingly for climaxes, major boss entrances, cataclysmic events, or pivotal plot twists to create a massive impact.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      prompt: {
        type: Type.STRING,
        description: 'A cinematic description of the scene to generate as a video. Focus on movement and atmosphere. e.g. "A dragon breathing fire across a battlefield, cinematic lighting".',
      },
    },
    required: ['prompt'],
  },
};

const assignClassToCharacterTool: FunctionDeclaration = {
  name: 'assignClassToCharacter',
  description: 'Assigns a class to a previously classless character when they achieve a significant story milestone that aligns with a class archetype. This is a permanent change to the character sheet.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      characterName: {
        type: Type.STRING,
        description: 'The name of the character who is gaining a class.',
      },
      className: {
        type: Type.STRING,
        description: 'The name of the class to assign to the character. Must be one of the available classes.',
      },
    },
    required: ['characterName', 'className'],
  },
};

interface CampaignTheme {
  id: string;
  nameKey: string;
  descriptionKey: string;
  promptFragment: string;
}

const campaignThemes: CampaignTheme[] = [
  { id: 'high-fantasy', nameKey: 'theme_high_fantasy', descriptionKey: 'theme_high_fantasy_desc', promptFragment: 'An epic high fantasy adventure about saving the world from a great evil' },
  { id: 'grimdark', nameKey: 'theme_grimdark', descriptionKey: 'theme_grimdark_desc', promptFragment: 'A grimdark story in a morally ambiguous world where choices have heavy consequences' },
  { id: 'mystery', nameKey: 'theme_mystery', descriptionKey: 'theme_mystery_desc', promptFragment: 'A detective-style mystery involving a strange crime in a major city' },
  { id: 'intrigue', nameKey: 'theme_intrigue', descriptionKey: 'theme_intrigue_desc', promptFragment: 'A political intrigue campaign filled with spies, nobles, and conspiracies' },
  { id: 'exploration', nameKey: 'theme_exploration', descriptionKey: 'theme_exploration_desc', promptFragment: 'A journey of exploration into uncharted territories, discovering lost ruins and new civilizations' },
  { id: 'custom', nameKey: 'theme_custom', descriptionKey: 'theme_custom_desc', promptFragment: '' }
];


const ResourceBar: React.FC<{
    label: string;
    colorClass: string;
    current: number;
    max: number;
    onUpdate: (value: number) => void;
}> = ({ label, colorClass, current, max, onUpdate }) => {
    const [isEditing, setIsEditing] = useState(false);
    const [editValue, setEditValue] = useState(current.toString());

    useEffect(() => {
        if (!isEditing) {
            setEditValue(current.toString());
        }
    }, [current, isEditing]);

    const handleBlur = () => {
        const value = parseInt(editValue, 10);
        if (!isNaN(value)) {
            onUpdate(value);
        }
        setIsEditing(false);
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Enter') {
            handleBlur();
        } else if (e.key === 'Escape') {
            setEditValue(current.toString());
            setIsEditing(false);
        }
    };
    
    return (
        <div>
            <div className="flex justify-between items-baseline text-xs mb-0.5">
                <span className={`font-bold ${colorClass.replace('bg-', 'text-').replace('-500', '-400')}`}>{label}</span>
                {isEditing ? (
                     <input
                        type="number"
                        value={editValue}
                        onChange={(e) => setEditValue(e.target.value)}
                        onBlur={handleBlur}
                        onKeyDown={handleKeyDown}
                        autoFocus
                        className="w-12 bg-zinc-900/80 text-right text-slate-100 text-xs p-0 border-b border-blue-500 focus:outline-none"
                    />
                ) : (
                    <span onClick={() => setIsEditing(true)} className="text-slate-300 cursor-pointer">{current} / {max}</span>
                )}
            </div>
            <div className="w-full bg-zinc-700 rounded-full h-2 group" onClick={() => setIsEditing(true)}>
                <div className={`${colorClass} h-2 rounded-full transition-all duration-300`} style={{ width: `${(current / max) * 100}%` }}></div>
            </div>
        </div>
    );
};

const generateVideo = async (prompt: string): Promise<string | null> => {
    try {
        if (typeof window !== 'undefined' && (window as any).aistudio) {
             const aistudio = (window as any).aistudio;
             if (!await aistudio.hasSelectedApiKey()) {
                 await aistudio.openSelectKey();
             }
        }

        // Always create a new instance to ensure we pick up the selected key
        const veoAi = new GoogleGenAI({ apiKey: process.env.API_KEY! });

        let operation = await veoAi.models.generateVideos({
            model: 'veo-3.1-fast-generate-preview',
            prompt: prompt,
            config: {
                numberOfVideos: 1,
                resolution: '1080p',
                aspectRatio: '16:9'
            }
        });

        while (!operation.done) {
            await new Promise(resolve => setTimeout(resolve, 5000));
            operation = await veoAi.operations.getVideosOperation({operation: operation});
        }

        if (operation.response?.generatedVideos?.[0]?.video?.uri) {
            const downloadLink = operation.response.generatedVideos[0].video.uri;
            // Fetch the blob to avoid auth issues in standard video tags and to handle the key
            const res = await fetch(`${downloadLink}&key=${process.env.API_KEY}`);
            if (!res.ok) throw new Error('Failed to download video');
            const blob = await res.blob();
            return URL.createObjectURL(blob);
        }
        return null;
    } catch (e) {
        console.error("Video generation failed", e);
        return null;
    }
}

const CampaignPlayScreen: React.FC<CampaignPlayScreenProps> = ({ rpgData, setRpgData, campaignSession, setCampaignSession, onExit }) => {
    const { t } = useLanguage();
    const [chat, setChat] = useState<Chat | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [userInput, setUserInput] = useState('');
    const chatEndRef = useRef<HTMLDivElement>(null);
    const [p2p, setP2p] = useState<P2PService | null>(null);

    // Initialize P2P for Host if Online
    useEffect(() => {
        if (campaignSession?.isOnline && !p2p) {
            const service = new P2PService(campaignSession.id);
            setP2p(service);
            
            const unsubscribe = service.onMessage((msg: P2PMessage) => {
                if (msg.type === 'PLAYER_ACTION') {
                    // Handle dice rolls or chat from players
                    const { characterId, actionText } = msg.payload;
                    const char = campaignSession.participants.find(p => p.id === characterId);
                    if (char) {
                        const actionMsg = `${char.name}: ${actionText}`;
                        setCampaignSession(prev => {
                            if (!prev) return null;
                            const updatedSession = {
                                ...prev,
                                playerActions: [...prev.playerActions, actionMsg],
                                // If it's a turn-based thing, we might auto-advance, but for dice rolls we just log it
                                messages: [...prev.messages, { id: `action-${Date.now()}`, role: 'user' as const, text: actionText, characterId: char.id, characterName: char.name, characterImage: char.image }]
                            };
                             // Broadcast update
                            service.sendMessage({ type: 'HOST_STATE_UPDATE', payload: { session: updatedSession } });
                            return updatedSession;
                        });
                    }
                } else if (msg.type === 'PLAYER_UPDATE_CHARACTER') {
                    // Handle sheet updates (HP, Inventory, etc.)
                    const { characterId, updates, message } = msg.payload;
                    
                    setCampaignSession(prev => {
                        if (!prev) return null;
                        
                        // Update Participant State
                        const newParticipants = prev.participants.map(p => 
                            p.id === characterId ? { ...p, ...updates } : p
                        );
                        
                        // Optional: Log the update as a system message
                        let newMessages = prev.messages;
                        if (message) {
                            newMessages = [...prev.messages, { 
                                id: `sys-${Date.now()}`, 
                                role: 'model' as const, 
                                text: `[System] ${message}` 
                            }];
                        }

                        const updatedSession = { ...prev, participants: newParticipants, messages: newMessages };
                        
                        // Also update global RPG Data persistence
                        setRpgData(prevRpg => ({
                            ...prevRpg,
                            characters: prevRpg.characters.map(c => {
                                if (c.id === characterId) {
                                    // Map participant updates back to full character sheet structure where possible
                                    // Note: ParticipantState is a subset, so we merge carefully
                                    return { ...c, ...updates };
                                }
                                return c;
                            })
                        }));

                        service.sendMessage({ type: 'HOST_STATE_UPDATE', payload: { session: updatedSession } });
                        return updatedSession;
                    });
                }
            });

            return () => {
                unsubscribe();
                service.close();
            };
        }
    }, [campaignSession?.isOnline, campaignSession?.id]);

    useEffect(() => {
        chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }, [campaignSession?.messages, loading]);

    const processFunctionCalls = (functionCalls: any[]) => {
        for (const call of functionCalls) {
            if (call.name === 'generateSceneImage') {
                const description = call.args.description;
                const imageId = `image-${Date.now()}`;
                
                setCampaignSession(prev => prev ? ({ ...prev, messages: [...prev.messages, {
                    id: imageId,
                    role: 'model',
                    text: `Generating illustration: "${description.substring(0, 80)}..."`,
                    isLoadingImage: true
                }]}) : null);

                generateImage(description).then(imageUrl => {
                    setCampaignSession(prev => {
                         if (!prev) return null;
                         const updated = { ...prev, messages: prev.messages.map(msg => 
                            msg.id === imageId 
                                ? { ...msg, image: imageUrl, isLoadingImage: false, text: '' }
                                : msg
                        )};
                        if (p2p) p2p.sendMessage({ type: 'HOST_STATE_UPDATE', payload: { session: updated } });
                        return updated;
                    });
                }).catch(err => {
                    console.error("Image generation failed:", err);
                     setCampaignSession(prev => prev ? ({ ...prev, messages: prev.messages.map(msg => 
                        msg.id === imageId 
                            ? { ...msg, isLoadingImage: false, text: 'Sorry, the illustration could not be created.' }
                            : msg
                    )}) : null);
                });
            } else if (call.name === 'generateDramaticVideo') {
                const prompt = call.args.prompt;
                const videoId = `video-${Date.now()}`;

                setCampaignSession(prev => prev ? ({ ...prev, messages: [...prev.messages, {
                    id: videoId,
                    role: 'model',
                    text: `Generating cinematic: "${prompt.substring(0, 80)}..." (This may take a minute)`,
                    isLoadingVideo: true
                }]}) : null);

                generateVideo(prompt).then(videoUrl => {
                    setCampaignSession(prev => {
                        if (!prev) return null;
                        const updated = { ...prev, messages: prev.messages.map(msg =>
                            msg.id === videoId
                                ? { ...msg, video: videoUrl || undefined, isLoadingVideo: false, text: videoUrl ? '' : 'Failed to generate cinematic.' }
                                : msg
                        )};
                        if (p2p) p2p.sendMessage({ type: 'HOST_STATE_UPDATE', payload: { session: updated } });
                        return updated;
                    });
                }).catch(err => {
                    console.error("Video generation failed:", err);
                    setCampaignSession(prev => prev ? ({ ...prev, messages: prev.messages.map(msg =>
                        msg.id === videoId
                            ? { ...msg, isLoadingVideo: false, text: 'Sorry, the cinematic could not be created.' }
                            : msg
                    )}) : null);
                });

            } else if (call.name === 'assignClassToCharacter') {
                const { characterName, className } = call.args;
                
                const characterToUpdate = rpgData.characters.find(c => c.name === characterName);
                const classToAssign = rpgData.classes.find(c => c.name === className);

                if (characterToUpdate && classToAssign) {
                    setRpgData(prevRpgData => {
                        const newCharacters = prevRpgData.characters.map(char => {
                            if (char.id === characterToUpdate.id) {
                                return { ...char, rpgClass: classToAssign };
                            }
                            return char;
                        });
                        return { ...prevRpgData, characters: newCharacters };
                    });

                    setCampaignSession(prev => {
                        if (!prev) return null;
                        const newParticipants = prev.participants.map(p => {
                            if (p.name === characterName) {
                                return { ...p, rpgClassName: classToAssign.name };
                            }
                            return p;
                        });
                        const updated = { ...prev, participants: newParticipants };
                        if (p2p) p2p.sendMessage({ type: 'HOST_STATE_UPDATE', payload: { session: updated } });
                        return updated;
                    });
                }
            }
        }
    };

    useEffect(() => {
      if (campaignSession && campaignSession.systemInstruction) {
          const history = campaignSession.messages
              .filter(msg => !msg.isLoadingImage && !msg.isLoadingVideo && msg.text)
              .map(msg => ({
                  role: msg.role,
                  parts: [{ text: msg.text }]
              }));
          
          const newChat = ai.chats.create({
              model: 'gemini-2.5-flash',
              history,
              config: {
                  systemInstruction: campaignSession.systemInstruction,
                  temperature: 0.8,
                  tools: [{ functionDeclarations: [generateSceneImageTool, generateDramaticVideoTool, assignClassToCharacterTool] }]
              }
          });
          setChat(newChat);
      } else {
          setChat(null);
      }
  }, [campaignSession?.systemInstruction, campaignSession?.id]); // Also depends on ID to re-create chat for new session

    useEffect(() => {
        if (!campaignSession) return;
        const isModelTurn = campaignSession && campaignSession.participants.length > 0 && campaignSession.currentTurnIndex >= campaignSession.participants.length;

        if (isModelTurn && !loading) {
            const handleModelTurn = async () => {
                if (!chat || !campaignSession || campaignSession.playerActions.length === 0) return;
                setLoading(true);
                setError(null);
                const actionsPrompt = "Here are the actions from the players this round:\n" + campaignSession.playerActions.join("\n");
                try {
                    const response = await chat.sendMessage({ message: actionsPrompt });
                    const responseText = response.text;
                    const functionCalls = response.functionCalls;
                    const newMessages: Message[] = [];
                    if (responseText) {
                        newMessages.push({ id: `text-${Date.now()}`, role: 'model', text: responseText });
                    }
                    setCampaignSession(prev => {
                        if (!prev) return null;
                        const updated = { ...prev, messages: [...prev.messages, ...newMessages], playerActions: [], currentTurnIndex: 0 };
                        if (p2p) p2p.sendMessage({ type: 'HOST_STATE_UPDATE', payload: { session: updated } });
                        return updated;
                    });
                    if (functionCalls && functionCalls.length > 0) {
                        processFunctionCalls(functionCalls);
                    }
                } catch (e) {
                    console.error("Error sending message:", e);
                    setError(t('error_sending_message'));
                } finally {
                    setLoading(false);
                }
            };
            handleModelTurn();
        }
    }, [campaignSession, loading, chat, t, p2p]);

    const handlePlayerTurn = async () => {
        if (!userInput.trim() || loading || !campaignSession) return;
        const currentCharacter = campaignSession.participants[campaignSession.currentTurnIndex];
        if (!currentCharacter) return;
        const text = userInput.trim();
        setUserInput('');
        const newPlayerAction = `${currentCharacter.name}: ${text}`;
        const newMessage: Message = { id: Date.now().toString(), role: 'user', text, characterId: currentCharacter.id, characterName: currentCharacter.name, characterImage: currentCharacter.image };
        setCampaignSession(prev => {
            if (!prev) return null;
            const updated = { ...prev, messages: [...prev.messages, newMessage], playerActions: [...prev.playerActions, newPlayerAction], currentTurnIndex: prev.currentTurnIndex + 1 };
            if (p2p) p2p.sendMessage({ type: 'HOST_STATE_UPDATE', payload: { session: updated } });
            return updated;
        });
    };

    const handleStatChange = (characterId: string, stat: 'hp' | 'mp' | 'sp', newCurrent: number) => {
        setCampaignSession(prev => {
            if (!prev) return null;
            const updated = { ...prev, participants: prev.participants.map(p => {
                    if (p.id === characterId) {
                        const newStatValue = { ...p[stat] };
                        newStatValue.current = Math.max(0, Math.min(newStatValue.max, newCurrent));
                        return { ...p, [stat]: newStatValue };
                    }
                    return p;
                })
            };
            if (p2p) p2p.sendMessage({ type: 'HOST_STATE_UPDATE', payload: { session: updated } });
            return updated;
        });
    };
    
    const handleRemoveCharacter = (characterId: string) => {
        if (!campaignSession) return;
        const character = campaignSession.participants.find(p => p.id === characterId);
        if (!character) return;
        if (window.confirm(t('confirm_remove_character', { name: character.name }))) {
            const newParticipants = campaignSession.participants.filter(p => p.id !== characterId);
            if (newParticipants.length === 0) {
                // If last participant is removed, treat it like deleting the campaign from play view.
                // This is a complex state change, maybe better to just inform user.
                alert("Last participant removed. Exiting campaign.");
                onExit();
                return;
            }
            let newTurnIndex = campaignSession.currentTurnIndex;
            const removedCharacterIndex = campaignSession.participants.findIndex(p => p.id === characterId);
            if (removedCharacterIndex < newTurnIndex) {
                newTurnIndex--;
            } else if (removedCharacterIndex === newTurnIndex && newTurnIndex >= newParticipants.length) {
                newTurnIndex = newParticipants.length; 
            }
            const systemMessage = { id: `system-${Date.now()}`, role: 'model' as const, text: `[System] ${character.name} has left the campaign.` };
            const updated = { ...campaignSession, participants: newParticipants, messages: [...campaignSession.messages, systemMessage], currentTurnIndex: newTurnIndex };
            setCampaignSession(updated);
            if (p2p) p2p.sendMessage({ type: 'HOST_STATE_UPDATE', payload: { session: updated } });
        }
    };

    const MessageBubble: React.FC<{ message: Message }> = ({ message }) => {
        const isModel = message.role === 'model';
        return (
          <div className={`flex items-start gap-3 my-4 animate-fadeIn ${isModel ? 'justify-start' : 'justify-end'}`}>
            {isModel && (
              <div className="w-8 h-8 flex-shrink-0 bg-zinc-800 rounded-full flex items-center justify-center border border-zinc-700">
                <MagicIcon className="w-5 h-5 text-blue-400" />
              </div>
            )}
            <div className={`p-4 rounded-lg max-w-2xl ${isModel ? 'bg-zinc-900 border border-zinc-800' : 'bg-blue-600 text-white'}`}>
                {message.role === 'user' && message.characterName && (
                    <p className="font-bold text-sm mb-1 text-blue-200">{message.characterName}</p>
                )}
                {message.text && <p className="whitespace-pre-wrap">{message.text}</p>}
                
                {message.isLoadingImage && <div className="mt-2 flex items-center justify-center p-4"><LoadingSpinner /></div>}
                {message.image && (
                    <a href={message.image} target="_blank" rel="noopener noreferrer">
                        <img src={message.image} alt="Generated campaign scene" className="mt-2 rounded-lg max-w-full h-auto cursor-pointer" />
                    </a>
                )}

                {message.isLoadingVideo && (
                    <div className="mt-2 flex flex-col items-center justify-center p-4 bg-black/30 rounded-lg">
                        <LoadingSpinner />
                        <p className="text-xs text-slate-400 mt-2">Generating Cinematic (Veo)...</p>
                    </div>
                )}
                {message.video && (
                    <video controls autoPlay loop className="mt-2 rounded-lg max-w-full w-full shadow-lg border border-zinc-800">
                        <source src={message.video} type="video/mp4" />
                        Your browser does not support the video tag.
                    </video>
                )}
            </div>
            {!isModel && (
                <div className="w-8 h-8 flex-shrink-0 bg-zinc-800 rounded-full flex items-center justify-center border border-zinc-700 overflow-hidden">
                    {message.characterImage ? (
                        <img src={message.characterImage} alt={message.characterName} className="w-full h-full object-cover"/>
                    ) : (
                        <PersonIcon className="w-5 h-5 text-slate-300" />
                    )}
                </div>
            )}
          </div>
        );
      };

    if (!campaignSession) return null;

    const currentTurnParticipant = campaignSession.participants[campaignSession.currentTurnIndex];
    const turnOrderParticipants = [...campaignSession.participants, { id: 'model', name: t('ai_dungeon_master') }];

    return (
        <div className="flex flex-col h-full max-w-7xl mx-auto w-full animate-fadeIn">
            <div className="flex justify-between items-center mb-4 pb-4 border-b border-zinc-800">
                <button onClick={onExit} className="flex items-center gap-2 px-3 py-1 bg-zinc-800/50 border border-zinc-700/80 rounded-md text-slate-300 hover:bg-zinc-800 hover:text-white transition-colors text-sm">
                    <ArrowLeftIcon className="w-4 h-4" />
                    {t('back_to_hub')}
                </button>
                <h1 className="text-2xl font-bold text-white">{campaignSession.name}</h1>
                <div className="w-28"></div> {/* Spacer to balance the back button */}
            </div>
            <div className="flex-1 flex overflow-hidden">
                <div className="w-72 flex-shrink-0 border-r border-zinc-800/50 pr-4 overflow-y-auto">
                    <h2 className="text-xl font-bold text-white mb-4 sticky top-0 bg-zinc-950/80 backdrop-blur-sm py-2">{t('turn_order')}</h2>
                    <div className="space-y-3">
                        {turnOrderParticipants.map((participant, index) => {
                            const isCurrentTurn = index === campaignSession.currentTurnIndex;
                            const isNextTurn = index === campaignSession.currentTurnIndex + 1 && index < turnOrderParticipants.length;
                            if (participant.id === 'model') {
                                return (
                                    <div key="model-turn" className={`p-3 rounded-lg border-2 transition-all ${isCurrentTurn ? 'border-blue-500 bg-blue-600/10' : 'border-zinc-800'}`}>
                                        <div className="flex items-center gap-3">
                                            <div className="w-12 h-12 rounded-full flex-shrink-0 bg-zinc-800 flex items-center justify-center"><MagicIcon className="w-6 h-6 text-blue-400" /></div>
                                            <div className="flex-grow min-w-0"><p className="font-bold text-slate-100 truncate">{participant.name}</p>{isCurrentTurn && <p className="text-xs font-semibold text-blue-400">{t('current_turn')}</p>}</div>
                                        </div>
                                    </div>
                                );
                            }
                            const char = participant as ParticipantState;
                            return (
                                 <div key={char.id} className={`p-3 rounded-lg border-2 transition-all relative group ${isCurrentTurn ? 'border-blue-500 bg-blue-600/10' : isNextTurn ? 'border-yellow-500/50' : 'border-zinc-800'}`}>
                                    <button onClick={() => handleRemoveCharacter(char.id)} className="absolute top-1 right-1 p-1 bg-red-600/50 rounded-full text-white hover:bg-red-600 transition-all opacity-0 group-hover:opacity-100" title={t('remove_from_campaign')}><XIcon className="w-3 h-3" /></button>
                                    <div className="flex items-center gap-3">
                                        <div className="w-12 h-12 rounded-full overflow-hidden flex-shrink-0 bg-zinc-800">{char.image ? <img src={char.image} alt={char.name} className="w-full h-full object-cover" /> : <PersonIcon className="w-full h-full text-slate-500 p-2"/>}</div>
                                        <div className="flex-grow min-w-0">
                                            <p className="font-bold text-slate-100 truncate">{char.name}</p>
                                            <div className="text-xs">{isCurrentTurn && <span className="font-semibold text-blue-400">{t('current_turn')}</span>}{isNextTurn && <span className="font-semibold text-yellow-400">{t('next_turn')}</span>}{!isCurrentTurn && !isNextTurn && <span className="text-slate-400">Lvl {char.level} {char.rpgClassName || t('classless')}</span>}</div>
                                        </div>
                                    </div>
                                     <div className="mt-2 pt-2 border-t border-zinc-800 space-y-1.5">
                                        <ResourceBar label="HP" colorClass="bg-red-500" current={char.hp.current} max={char.hp.max} onUpdate={(val) => handleStatChange(char.id, 'hp', val)} />
                                        <ResourceBar label="MP" colorClass="bg-blue-500" current={char.mp.current} max={char.mp.max} onUpdate={(val) => handleStatChange(char.id, 'mp', val)} />
                                        <ResourceBar label="SP" colorClass="bg-green-500" current={char.sp.current} max={char.sp.max} onUpdate={(val) => handleStatChange(char.id, 'sp', val)} />
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>
                <div className="flex-1 flex flex-col pl-4">
                     <div className="flex-1 overflow-y-auto pr-4 -mr-4 mb-4">
                        {campaignSession.messages.map((msg) => <MessageBubble key={msg.id} message={msg} />)}
                        {loading && campaignSession.currentTurnIndex >= campaignSession.participants.length && (
                            <div className="flex items-start gap-3 my-4 justify-start animate-fadeIn">
                                <div className="w-8 h-8 flex-shrink-0 bg-zinc-800 rounded-full flex items-center justify-center border border-zinc-700"><MagicIcon className="w-5 h-5 text-blue-400" /></div>
                                <div className="p-4 rounded-lg max-w-2xl bg-zinc-900 border border-zinc-800 flex items-center space-x-1">
                                    <span className="w-2 h-2 bg-slate-400 rounded-full animate-pulse [animation-delay:0s]"></span>
                                    <span className="w-2 h-2 bg-slate-400 rounded-full animate-pulse [animation-delay:0.2s]"></span>
                                    <span className="w-2 h-2 bg-slate-400 rounded-full animate-pulse [animation-delay:0.4s]"></span>
                                </div>
                            </div>
                        )}
                        <div ref={chatEndRef} />
                    </div>
                    <div className="flex-shrink-0 pt-2">
                        {error && <p className="text-red-400 mb-2 text-center">{error}</p>}
                        <div className="bg-zinc-900/50 p-3 rounded-lg border border-zinc-800">
                            <label className="text-sm font-semibold mb-2 block text-slate-300">{currentTurnParticipant ? t('its_your_turn', {name: currentTurnParticipant.name}) : t('ai_is_thinking')}</label>
                            <div className="flex space-x-4 items-start">
                                <textarea value={userInput} onChange={e => setUserInput(e.target.value)} onKeyDown={(e) => {if (e.key === 'Enter' && !e.shiftKey) {e.preventDefault(); handlePlayerTurn();}}} placeholder={t('chat_input_placeholder')} className="flex-1 bg-zinc-800 border border-zinc-700 rounded-md p-3 text-white focus:ring-2 focus:ring-blue-500 resize-none h-12 transition-all focus:h-24" rows={1} disabled={loading || !currentTurnParticipant}/>
                                <button onClick={handlePlayerTurn} disabled={loading || !userInput || !currentTurnParticipant} className="px-6 py-3 bg-blue-600 text-white font-semibold rounded-md hover:bg-blue-700 transition-colors disabled:bg-zinc-700 disabled:cursor-not-allowed self-stretch">{t('end_turn')}</button>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
      );
};

const CampaignHubScreen: React.FC<CampaignHubProps> = ({ rpgData, campaigns, setCampaigns, onPlay, onNewCampaign }) => {
    const { t } = useLanguage();
    const [deletingCampaign, setDeletingCampaign] = useState<CampaignSession | null>(null);
    const importFileRef = useRef<HTMLInputElement>(null);
  
    const handleConfirmDelete = () => {
        if (!deletingCampaign) return;
        setCampaigns(prev => prev.filter(c => c.id !== deletingCampaign.id));
        setDeletingCampaign(null);
    };
  
    const handleExportCampaign = (campaign: CampaignSession) => {
      const dataStr = JSON.stringify(campaign, null, 2);
      const dataBlob = new Blob([dataStr], { type: 'application/json' });
      const url = URL.createObjectURL(dataBlob);
      const link = document.createElement('a');
      const fileName = `campaign_${campaign.name.replace(/\s+/g, '_') || 'session'}.rpgcampaign`;
      link.download = fileName;
      link.href = url;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    };
  
    const handleImportCampaign = (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (e) => {
        try {
          const content = e.target?.result as string;
          const loadedSessionData: Omit<CampaignSession, 'id' | 'name'> = JSON.parse(content);
          if (loadedSessionData.systemInstruction && loadedSessionData.participants) {
            const newSession: CampaignSession = {
                ...loadedSessionData,
                id: `imported-${Date.now()}`,
                name: (loadedSessionData as CampaignSession).name || rpgData.setting.worldName || `Imported Campaign`,
            };
            setCampaigns(prev => [...prev, newSession]);
            alert(t('campaign_imported'));
          } else {
            throw new Error("Invalid campaign file format.");
          }
        } catch (err) {
          console.error("Error loading or parsing campaign file", err);
          alert(t('campaign_import_error'));
        }
      };
      reader.readAsText(file);
      event.target.value = '';
    };
  
    return (
        <div className="animate-fadeInUp">
            <div className="flex justify-between items-center mb-6">
                <h1 className="text-3xl font-bold text-white">{t('campaign_hub')}</h1>
                <div className="flex space-x-2">
                    <input type="file" ref={importFileRef} onChange={handleImportCampaign} className="hidden" accept=".rpgcampaign,application/json" />
                    <button onClick={() => importFileRef.current?.click()} className="px-4 py-2 bg-zinc-700 text-white font-semibold rounded-md hover:bg-zinc-600 transition-colors text-sm">{t('import_campaign')}</button>
                    <button onClick={onNewCampaign} className="px-4 py-2 bg-blue-600 text-white font-semibold rounded-md hover:bg-blue-700 transition-colors text-sm">{t('new_campaign')}</button>
                </div>
            </div>

            <div className="flex flex-wrap gap-6">
                {campaigns.map(campaign => (
                    <div key={campaign.id} className="bg-zinc-900 rounded-lg border border-zinc-800 shadow-md flex flex-col transition-all duration-300 hover:shadow-lg hover:border-blue-500/50 hover:-translate-y-1 w-full md:w-[calc(50%-1.5rem)] lg:w-[calc(33.33%-1.5rem)]">
                        <div className="p-6 flex-grow">
                            <h2 className="text-xl font-bold text-blue-400 truncate" title={campaign.name}>{campaign.name}</h2>
                            <p className="text-sm text-slate-400 italic mt-1 truncate" title={campaign.themePrompt}>"{campaign.themePrompt}"</p>

                            <div className="mt-4 pt-4 border-t border-zinc-800">
                                <h3 className="text-sm font-semibold text-slate-300 mb-2">{t('participants')}</h3>
                                <div className="flex -space-x-4">
                                    {campaign.participants.map(p => (
                                        <div key={p.id} className="w-12 h-12 rounded-full overflow-hidden border-2 border-zinc-950 bg-zinc-800 flex items-center justify-center" title={p.name}>
                                            {p.image ? <img src={p.image} alt={p.name} className="w-full h-full object-cover" /> : <PersonIcon className="w-8 h-8 text-slate-500"/>}
                                        </div>
                                    ))}
                                    {campaign.participants.length === 0 && <p className="text-xs text-slate-500 pl-4">{t('no_characters_to_select')}</p>}
                                </div>
                            </div>
                        </div>
                        <div className="bg-zinc-950/50 px-6 py-3 mt-auto border-t border-zinc-800/50 flex items-center justify-between">
                            <div className="flex items-center space-x-2">
                                <button onClick={() => handleExportCampaign(campaign)} className="px-3 py-1.5 bg-zinc-700 text-white font-semibold rounded-md hover:bg-zinc-600 transition-colors text-xs">{t('export_campaign')}</button>
                                <button onClick={() => setDeletingCampaign(campaign)} className="p-2 bg-red-600/20 text-red-300 rounded-md hover:bg-red-600/40 transition-colors" title={t('delete')}>
                                    <TrashIcon className="w-4 h-4" />
                                </button>
                            </div>
                            <button onClick={() => onPlay(campaign.id)} className="px-5 py-2 bg-blue-600 text-white font-semibold rounded-md hover:bg-blue-700 transition-colors text-sm">{t('continue_campaign')}</button>
                        </div>
                    </div>
                ))}
            </div>


            <DeletionModal
                isOpen={!!deletingCampaign}
                onClose={() => setDeletingCampaign(null)}
                onConfirm={handleConfirmDelete}
                itemName={deletingCampaign?.name || "Campaign"}
                dependencies={[]}
                isBlocked={false}
                entityType="campaign"
            />
        </div>
    );
};

const CharacterSelectionScreen: React.FC<CharacterSelectionProps> = (props) => {
    const { t } = useLanguage();
    const { rpgData, selectedTheme, setSelectedTheme, customDetails, setCustomDetails, selectedCharacterIds, setSelectedCharacterIds, handleStartCampaign, loading, error, setCampaignSessions, isCreatingNew, onCancelCreation } = props;
    const handleCharacterToggle = (id: string) => { setSelectedCharacterIds(selectedCharacterIds.includes(id) ? selectedCharacterIds.filter(charId => charId !== id) : [...selectedCharacterIds, id]); };
    const importFileRef = useRef<HTMLInputElement>(null);

    const handleImportCampaign = (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (e) => {
          try {
            const content = e.target?.result as string;
            const loadedSessionData = JSON.parse(content);
            if (loadedSessionData.systemInstruction && loadedSessionData.participants) {
                const newSession: CampaignSession = {
                    ...loadedSessionData,
                    id: `imported-${Date.now()}`,
                    name: (loadedSessionData as CampaignSession).name || rpgData.setting.worldName || `Imported Campaign`,
                };
              setCampaignSessions(prev => [...prev, newSession]);
              alert(t('campaign_imported'));
            } else {
              throw new Error("Invalid campaign file format.");
            }
          } catch (err) {
            console.error("Error loading or parsing campaign file", err);
            alert(t('campaign_import_error'));
          }
        };
        reader.readAsText(file);
        event.target.value = '';
    };

    return (
        <div className="max-w-5xl mx-auto w-full">
            <div className="flex justify-between items-center mb-4">
                <div>
                    <h1 className="text-3xl font-bold text-white mb-2">{t('multiplayer_campaign_setup')}</h1>
                    <p className="text-slate-400">{t('campaign_not_started_prompt')}</p>
                </div>
                <div className="flex-shrink-0 flex items-center gap-2">
                    {isCreatingNew && onCancelCreation && (
                        <button onClick={onCancelCreation} className="flex items-center gap-2 px-4 py-2 bg-zinc-800/50 border border-zinc-700/80 rounded-md text-slate-300 hover:bg-zinc-800 hover:text-white transition-colors text-sm">
                            <ArrowLeftIcon className="w-4 h-4" />
                            {t('back_to_hub')}
                        </button>
                    )}
                    <input type="file" ref={importFileRef} onChange={handleImportCampaign} className="hidden" accept=".rpgcampaign,application/json" />
                    <button onClick={() => importFileRef.current?.click()} className="px-4 py-2 bg-zinc-700 text-white font-semibold rounded-md hover:bg-zinc-600 transition-colors">
                        {t('import_campaign')}
                    </button>
                </div>
            </div>
            <div className="bg-zinc-900/50 p-6 rounded-lg border border-zinc-800 mt-4 animate-fadeInUp space-y-6">
                <div>
                    <h2 className="text-lg font-semibold text-slate-200 mb-3">{t('select_characters')}</h2>
                    {rpgData.characters.length > 0 ? (
                        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
                            {rpgData.characters.map(char => (
                                <div key={char.id} onClick={() => handleCharacterToggle(char.id)} className={`p-3 rounded-lg border-2 text-left transition-all cursor-pointer ${selectedCharacterIds.includes(char.id) ? 'bg-blue-600/20 border-blue-500' : 'bg-zinc-800/50 border-zinc-700 hover:border-zinc-600'}`}>
                                    <div className="flex items-center gap-3">
                                        <div className="w-10 h-10 rounded-full overflow-hidden flex-shrink-0 bg-zinc-700">{char.image ? <img src={char.image} alt={char.name} className="w-full h-full object-cover" /> : <PersonIcon className="w-full h-full text-slate-500 p-2"/>}</div>
                                        <div className="flex-grow min-w-0"><p className="font-bold text-slate-100 truncate">{char.name}</p><p className="text-xs text-slate-400 truncate">Lvl {char.level} {char.rpgClass?.name || t('classless')}</p></div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    ) : ( <p className="text-slate-500 text-center py-4">{t('no_characters_to_select')}</p> )}
                </div>
                 <div>
                    <h2 className="text-lg font-semibold text-slate-200 mb-3">{t('theme_selection_title')}</h2>
                    <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                        {campaignThemes.map(theme => (
                            <button key={theme.id} onClick={() => setSelectedTheme(theme)} className={`p-4 rounded-lg border-2 text-left transition-all duration-200 ${selectedTheme.id === theme.id ? 'bg-blue-600/20 border-blue-500 shadow-lg shadow-blue-600/10' : 'bg-zinc-800/50 border-zinc-700 hover:border-zinc-600 hover:bg-zinc-800'}`}>
                                <h3 className="font-bold text-slate-100">{t(theme.nameKey)}</h3>
                                <p className="text-xs text-slate-400 mt-1">{t(theme.descriptionKey)}</p>
                            </button>
                        ))}
                    </div>
                </div>
                <div className="flex space-x-4">
                    <input type="text" value={customDetails} onChange={(e) => setCustomDetails(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && handleStartCampaign(false)} placeholder={t(selectedTheme.id === 'custom' ? 'campaign_custom_placeholder' : 'campaign_details_placeholder')} className="flex-1 bg-zinc-800 border border-zinc-700 rounded-md p-3 text-white focus:ring-2 focus:ring-blue-500" disabled={loading}/>
                    <div className="flex items-center space-x-2">
                        <button onClick={() => handleStartCampaign(false)} disabled={loading || selectedCharacterIds.length === 0 || (selectedTheme.id === 'custom' && !customDetails)} className="px-6 py-3 bg-green-600 text-white font-semibold rounded-md hover:bg-green-700 transition-all duration-200 transform hover:-translate-y-0.5 active:scale-95 disabled:bg-zinc-700 disabled:cursor-not-allowed disabled:transform-none flex items-center justify-center min-w-[150px]">
                            {loading ? <LoadingSpinner /> : t('start_campaign')}
                        </button>
                        <button onClick={() => handleStartCampaign(true)} disabled={loading || selectedCharacterIds.length === 0 || (selectedTheme.id === 'custom' && !customDetails)} className="px-6 py-3 bg-blue-600 text-white font-semibold rounded-md hover:bg-blue-700 transition-all duration-200 transform hover:-translate-y-0.5 active:scale-95 disabled:bg-zinc-700 disabled:cursor-not-allowed disabled:transform-none flex items-center justify-center min-w-[150px]">
                            {loading ? <LoadingSpinner /> : t('start_multiplayer_campaign')}
                        </button>
                    </div>
                </div>
                {error && <p className="text-red-400 mt-4">{error}</p>}
            </div>
        </div>
    );
};

// --- Prop Interfaces ---
interface CampaignGeneratorScreenProps {
    rpgData: RPGData;
    setRpgData: React.Dispatch<React.SetStateAction<RPGData>>;
    campaignSessions: CampaignSession[];
    setCampaignSessions: React.Dispatch<React.SetStateAction<CampaignSession[]>>;
}

interface CampaignPlayScreenProps {
    rpgData: RPGData;
    setRpgData: React.Dispatch<React.SetStateAction<RPGData>>;
    campaignSession: CampaignSession | null;
    setCampaignSession: (update: CampaignSession | ((prev: CampaignSession | null) => CampaignSession | null)) => void;
    onExit: () => void;
}

interface CharacterSelectionProps extends CampaignGeneratorScreenProps {
    selectedTheme: CampaignTheme;
    setSelectedTheme: (theme: CampaignTheme) => void;
    customDetails: string;
    setCustomDetails: (details: string) => void;
    selectedCharacterIds: string[];
    setSelectedCharacterIds: (ids: string[]) => void;
    handleStartCampaign: (isOnline: boolean) => void;
    loading: boolean;
    error: string | null;
    isCreatingNew?: boolean;
    onCancelCreation?: () => void;
}

interface CampaignHubProps {
    rpgData: RPGData;
    campaigns: CampaignSession[];
    setCampaigns: React.Dispatch<React.SetStateAction<CampaignSession[]>>;
    onPlay: (campaignId: string) => void;
    onNewCampaign: () => void;
}
  
const CampaignGeneratorScreen: React.FC<CampaignGeneratorScreenProps> = (props) => {
    const { rpgData, setRpgData, campaignSessions, setCampaignSessions } = props;
    const { languageFullName, t } = useLanguage();
    
    const [view, setView] = useState<'hub' | 'setup' | 'lobby' | 'play'>('hub');
    const [activeCampaignId, setActiveCampaignId] = useState<string | null>(null);
    const [lobbyCampaign, setLobbyCampaign] = useState<CampaignSession | null>(null);
    
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [selectedCharacterIds, setSelectedCharacterIds] = useState<string[]>([]);
    const [customDetails, setCustomDetails] = useState('');
    const [selectedTheme, setSelectedTheme] = useState<CampaignTheme>(campaignThemes[0]);

    useEffect(() => {
        if (view === 'hub' && campaignSessions.length === 0) {
            setView('setup');
        }
    }, [campaignSessions, view]);

    const activeCampaign = useMemo(() => campaignSessions.find(c => c.id === activeCampaignId), [campaignSessions, activeCampaignId]);

    const handleUpdateCampaign = (updatedSession: CampaignSession) => {
        setCampaignSessions(prevSessions => 
            prevSessions.map(session => session.id === updatedSession.id ? updatedSession : session)
        );
    };

    const handleUpdateActiveCampaign = (update: CampaignSession | ((prev: CampaignSession | null) => CampaignSession | null)) => {
        setCampaignSessions(prevSessions => 
            prevSessions.map(session => {
                if (session.id === activeCampaignId) {
                    const updated = typeof update === 'function' ? update(session) : update;
                    return updated as CampaignSession;
                }
                return session;
            })
        );
    };

    const handleStartCampaign = async (isOnline: boolean) => {
        const finalInitialPrompt = selectedTheme.id === 'custom' ? customDetails : `${selectedTheme.promptFragment}${customDetails ? `. ${customDetails}`: ''}`;
        if (!finalInitialPrompt || loading || selectedCharacterIds.length === 0) return;
        setLoading(true);
        setError(null);
        try {
            const participatingCharacters = rpgData.characters.filter(c => selectedCharacterIds.includes(c.id));
            const initialParticipants: ParticipantState[] = participatingCharacters.map(c => ({ 
                id: c.id, 
                name: c.name, 
                image: c.image, 
                level: c.level, 
                rpgClassName: c.rpgClass?.name, 
                hp: { ...c.hp }, 
                mp: { ...c.mp }, 
                sp: { ...c.sp },
                inventory: c.inventory // Include Inventory for online play
            }));
            const playerCharactersContext = participatingCharacters.map(c => `- Name: ${c.name}\n  Race: ${c.race?.name || 'Unknown'}\n  Class: ${c.rpgClass?.name || 'Classless'}\n  Level: ${c.level}\n  Description: ${c.physicalAppearance}\n`).join('');
            const notableItemsString = [...rpgData.weapons.map(w => w.name), ...rpgData.items.map(i => i.name), ...rpgData.gear.map(g => g.name)].join(', ') || 'None defined';
            const creaturesString = rpgData.creatures.map(c => `${c.name} (Taming: ${c.tamingDifficulty || 'Unknown'})`).join('\n') || 'None defined';
            const systemInstruction = `
            IMPORTANT: You must conduct the entire campaign, including all your descriptions, dialogue, and responses, in ${languageFullName}. Do not switch languages. The players' initial prompt, "${finalInitialPrompt}", should also be understood as being in ${languageFullName}.
    
            You are an expert Dungeon Master for a tabletop role-playing game with multiple players. Your goal is to create a dynamic, interactive story for a party of adventurers. 
            You will describe the world, scenes, and non-player characters (NPCs). You will describe the consequences of the players' actions.
            The players will take turns providing their actions. After all players have acted, you will receive a combined list of their actions for that round. You must then provide a single, cohesive response that advances the story based on everything they did.
            Always wait for the full round of player actions before continuing the story. Keep your responses engaging but not overly long. Address the players as a group ("you all", "your party") or by their character names when appropriate.
            
            You have two special visualization abilities:
            1. 'generateSceneImage': Use this for standard scene setting, character introductions, or location visuals. It's quick and effective.
            2. 'generateDramaticVideo': Use this ONLY for major, pivotal moments. Boss fights, climatic plot twists, massive explosions, or legendary events. Do not use this for mundane actions.
            
            You must use creature 'Taming Difficulty' logically. Taming an 'Indomitable' creature should be a legendary quest.
            
            You have another special ability for character development. If a classless character performs actions that strongly align with a class archetype (e.g., a simple farmer shows exceptional bravery and martial prowess like a Warrior, or a curious scholar starts manipulating arcane energies like a Mage), you can narrate a pivotal moment where they unlock their potential. After this narration, you MUST call the 'assignClassToCharacter' function to permanently assign them their new class. This is a major character development event.
    
            Here is the context of the RPG world you are running:
            ---
            WORLD SETTING:
            Name: ${rpgData.setting.worldName}
            Lore: ${rpgData.setting.lore}
            ---
            THE PLAYER CHARACTERS (THE PARTY):
            ${playerCharactersContext}
            ---
            AVAILABLE RACES & CLASSES:
            Races: ${rpgData.races.map(r => r.name).join(', ') || 'None defined'}
            Classes: ${rpgData.classes.map(c => c.name).join(', ') || 'None defined'}
            ---
            KEY NPCS & CREATURES:
            NPCs: ${rpgData.npcs.map(n => `${n.name} (${n.role})`).join('\n') || 'None defined'}
            Creatures: ${creaturesString}
            ---
            The players want to start a campaign with this theme: "${finalInitialPrompt}".
            Begin the adventure with an exciting introductory scene tailored to this party and the world context.
            `;
            const newChat = ai.chats.create({ model: 'gemini-2.5-flash', config: { systemInstruction: systemInstruction, temperature: 0.8, tools: [{ functionDeclarations: [generateSceneImageTool, generateDramaticVideoTool, assignClassToCharacterTool] }] } });
            const response = await newChat.sendMessage({ message: "Let's begin." });
            const initialMessages: Message[] = [];
            const responseText = response.text;
            if (responseText) { initialMessages.push({ id: Date.now().toString(), role: 'model', text: responseText }); }
            
            const newCampaign: CampaignSession = {
                id: `campaign-${Date.now()}`,
                name: rpgData.setting.worldName || `Campaign ${new Date().toLocaleDateString()}`,
                systemInstruction,
                themePrompt: finalInitialPrompt,
                participants: initialParticipants,
                messages: initialMessages,
                currentTurnIndex: 0,
                playerActions: [],
                isOnline
            };
            
            setCampaignSessions(prev => [...prev, newCampaign]);
            
            if (isOnline) {
                setLobbyCampaign(newCampaign);
                setView('lobby');
            } else {
                setActiveCampaignId(newCampaign.id);
                setView('play');
            }

        } catch (e) {
            console.error("Error starting campaign:", e);
            setError(t('error_starting_campaign'));
        } finally {
            setLoading(false);
        }
    };
    
    const handleStartLobbyGame = (session: CampaignSession) => {
        setLobbyCampaign(null);
        setActiveCampaignId(session.id);
        setView('play');
    };

    switch(view) {
        case 'setup':
            return <CharacterSelectionScreen 
                {...props}
                selectedTheme={selectedTheme}
                setSelectedTheme={setSelectedTheme}
                customDetails={customDetails}
                setCustomDetails={setCustomDetails}
                selectedCharacterIds={selectedCharacterIds}
                setSelectedCharacterIds={setSelectedCharacterIds}
                handleStartCampaign={(isOnline) => handleStartCampaign(isOnline)}
                loading={loading}
                error={error}
                isCreatingNew={true}
                onCancelCreation={() => setView('hub')}
            />
        case 'lobby':
            if (!lobbyCampaign) {
                setView('hub'); // Should not happen, but as a fallback
                return null;
            }
            return <OnlineLobbyScreen
                rpgData={rpgData}
                campaign={lobbyCampaign}
                onStart={handleStartLobbyGame}
                onExit={() => { setLobbyCampaign(null); setView('hub'); }}
                updateCampaign={handleUpdateCampaign}
            />
        case 'play':
            return <CampaignPlayScreen 
                rpgData={rpgData}
                setRpgData={setRpgData}
                campaignSession={activeCampaign!} 
                setCampaignSession={handleUpdateActiveCampaign} 
                onExit={() => { setActiveCampaignId(null); setView('hub'); }}
            />
        case 'hub':
        default:
            return <CampaignHubScreen 
                rpgData={rpgData} 
                campaigns={campaignSessions} 
                setCampaigns={setCampaignSessions}
                onPlay={(id) => { setActiveCampaignId(id); setView('play'); }} 
                onNewCampaign={() => setView('setup')}
            />;
    }
};


export default CampaignGeneratorScreen;