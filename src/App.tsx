/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, Component, ReactNode } from 'react';
import { auth, db } from './lib/firebase';
import { onAuthStateChanged, signInWithPopup, GoogleAuthProvider, signOut, User } from 'firebase/auth';
import { doc, onSnapshot, collection, query, where, getDocs, addDoc, updateDoc, serverTimestamp, setDoc, getDocFromServer, orderBy, limit, increment, deleteDoc } from 'firebase/firestore';

// Error Handling
enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
  }
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
    },
    operationType,
    path
  }
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

class ErrorBoundary extends (Component as any) {
  constructor(props: any) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }

  render() {
    if (this.state.hasError) {
      let message = "문제가 발생했습니다. 잠시 후 다시 시도해주세요.";
      try {
        const errData = JSON.parse(this.state.error?.message || "");
        if (errData.error?.includes("insufficient permissions")) {
          message = "권한이 없습니다. 게임 설정이나 로그인을 확인해주세요.";
        }
      } catch (e) {}

      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F5F5F0] p-4">
          <div className="bg-white p-8 rounded-3xl shadow-xl max-w-md w-full text-center">
            <div className="w-16 h-16 bg-red-100 text-red-600 rounded-full flex items-center justify-center mx-auto mb-6">
              <RefreshCw className="w-8 h-8" />
            </div>
            <h2 className="text-2xl font-bold mb-4">오류가 발생했습니다</h2>
            <p className="text-gray-500 mb-8">{message}</p>
            <button 
              onClick={() => window.location.reload()}
              className="w-full py-4 bg-[#5A5A40] text-white rounded-2xl font-bold hover:bg-[#4A4A30] transition-all"
            >
              새로고침
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error("Please check your Firebase configuration.");
    }
  }
}
import { motion, AnimatePresence } from 'motion/react';
import { LogIn, LogOut, Plus, Users, Play, Image as ImageIcon, Send, Vote, Trophy, ArrowRight, RefreshCw, Heart, Bookmark, Trash2, Sparkles } from 'lucide-react';
import { cn } from './lib/utils';
import { QRCodeSVG } from 'qrcode.react';
import { analyzeArtwork, getFeedback, generateArtworkImage } from './services/aiService';

// Types
type GameStatus = 'lobby' | 'playing' | 'voting' | 'result' | 'finished';

interface RoundData {
  artworkUrl: string;
  artworkTitle?: string;
  artworkArtist?: string;
  artworkYear?: string;
  artworkDescription?: string;
  keywords?: string[];
  winningDescription?: string;
  generatedImageUrl?: string;
}

interface Game {
  id: string;
  hostId: string;
  status: GameStatus;
  rounds: number;
  currentRound: number;
  joinCode: string;
  roundsData: RoundData[];
  aiEnabled?: boolean;
}

interface Player {
  id: string;
  name: string;
  score: number;
  difficulty: '상' | '중' | '하';
}

interface Submission {
  id: string;
  playerId: string;
  playerName: string;
  content: string;
  round: number;
  aiFeedback?: string;
  keywords?: string[];
}

interface Scrap {
  id: string;
  playerId: string;
  artworkUrl: string;
  title: string;
  artist: string;
  year: string;
  description: string;
  notes: string;
  createdAt: any;
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [game, setGame] = useState<Game | null>(null);
  const [players, setPlayers] = useState<Player[]>([]);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [scraps, setScraps] = useState<Scrap[]>([]);
  const [view, setView] = useState<'landing' | 'teacher' | 'student' | 'game' | 'hall' | 'scrapbook'>('landing');
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [playerNameInput, setPlayerNameInput] = useState('');
  const [difficultyInput, setDifficultyInput] = useState<'상' | '중' | '하'>('중');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    testConnection();
    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUser(u);
    });
    return () => unsubscribe();
  }, []);

  // Listen to game changes
  useEffect(() => {
    if (!game?.id) return;
    const unsubGame = onSnapshot(doc(db, 'games', game.id), (doc) => {
      if (doc.exists()) {
        setGame({ id: doc.id, ...doc.data() } as Game);
      }
    }, (error) => handleFirestoreError(error, OperationType.GET, `games/${game.id}`));

    const unsubPlayers = onSnapshot(collection(db, 'games', game.id, 'players'), (snapshot) => {
      setPlayers(snapshot.docs.map(d => ({ id: d.id, ...d.data() } as Player)));
    }, (error) => handleFirestoreError(error, OperationType.GET, `games/${game.id}/players`));

    const unsubSubmissions = onSnapshot(collection(db, 'games', game.id, 'submissions'), (snapshot) => {
      setSubmissions(snapshot.docs.map(d => ({ id: d.id, ...d.data() } as Submission)));
    }, (error) => handleFirestoreError(error, OperationType.GET, `games/${game.id}/submissions`));

    return () => {
      unsubGame();
      unsubPlayers();
      unsubSubmissions();
    };
  }, [game?.id]);

  useEffect(() => {
    if (!user?.uid) {
      setScraps([]);
      return;
    }
    const q = query(collection(db, 'scraps'), where('playerId', '==', user.uid), orderBy('createdAt', 'desc'));
    const unsub = onSnapshot(q, (snapshot) => {
      setScraps(snapshot.docs.map(d => ({ id: d.id, ...d.data() } as Scrap)));
    }, (error) => handleFirestoreError(error, OperationType.GET, 'scraps'));
    return () => unsub();
  }, [user?.uid]);

  const handleGoogleLogin = async () => {
    try {
      const provider = new GoogleAuthProvider();
      await signInWithPopup(auth, provider);
      setView('teacher');
    } catch (err) {
      console.error(err);
      setError('로그인에 실패했습니다.');
    }
  };

  const handleCreateGame = async (artworkUrls: string[], aiEnabled: boolean) => {
    if (!user) return;
    setLoading(true);
    try {
      const joinCode = Math.random().toString(36).substring(2, 8).toUpperCase();
      
      const roundsData: RoundData[] = await Promise.all(artworkUrls.map(async (url) => {
        const analysis = await analyzeArtwork(url);
      return {
        artworkUrl: url,
        artworkTitle: analysis.title || "알 수 없는 작품",
        artworkArtist: analysis.artist || "미상",
        artworkYear: analysis.year || "알 수 없음",
        artworkDescription: analysis.description || "작품 정보를 불러올 수 없습니다.",
        keywords: analysis.keywords || ["미술", "감상"],
      };
    }));

      const gameRef = await addDoc(collection(db, 'games'), {
        hostId: user.uid,
        status: 'lobby',
        rounds: roundsData.length,
        currentRound: 1,
        joinCode,
        roundsData,
        aiEnabled,
        createdAt: serverTimestamp(),
      });

      setGame({ 
        id: gameRef.id, 
        hostId: user.uid, 
        status: 'lobby', 
        rounds: roundsData.length, 
        currentRound: 1, 
        joinCode,
        roundsData,
        aiEnabled
      });
      setView('game');
    } catch (err: any) {
      console.error("Game Creation Error:", err);
      if (err.message?.includes('quota')) {
        setError('AI 사용량이 초과되었습니다. 잠시 후 다시 시도해주세요.');
      } else if (err.code === 'permission-denied') {
        setError('데이터베이스 권한이 없습니다. 관리자에게 문의하세요.');
      } else if (err.message?.includes('too large')) {
        setError('이미지 용량이 너무 큽니다. 더 작은 이미지를 사용해주세요.');
      } else {
        setError(`게임을 생성하는 중 오류가 발생했습니다: ${err.message || '알 수 없는 오류'}`);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleJoinGame = async () => {
    setLoading(true);
    try {
      let gameDoc;
      if (joinCodeInput) {
        const q = query(collection(db, 'games'), where('joinCode', '==', joinCodeInput.toUpperCase()));
        const snapshot = await getDocs(q);
        if (snapshot.empty) {
          setError('유효하지 않은 코드입니다.');
          return;
        }
        gameDoc = snapshot.docs[0];
      } else {
        // Find the most recent active game
        const q = query(collection(db, 'games'), where('status', 'in', ['lobby', 'playing']), orderBy('createdAt', 'desc'), limit(1));
        const snapshot = await getDocs(q);
        if (snapshot.empty) {
          setError('진행 중인 게임이 없습니다.');
          return;
        }
        // Sort by createdAt manually if needed, but for now just take the first
        gameDoc = snapshot.docs[0];
      }

      const gameData = { id: gameDoc.id, ...gameDoc.data() } as Game;
      
      const playerRef = doc(collection(db, 'games', gameData.id, 'players'));
      await setDoc(playerRef, {
        name: playerNameInput,
        score: 0,
        difficulty: difficultyInput,
        joinedAt: serverTimestamp(),
      });

      setGame(gameData);
      localStorage.setItem('playerId', playerRef.id);
      setView('game');
    } catch (err) {
      console.error(err);
      setError('게임 입장에 실패했습니다.');
    } finally {
      setLoading(false);
    }
  };

  const handleStartGame = async () => {
    if (!game) return;
    await updateDoc(doc(db, 'games', game.id), { status: 'playing' });
  };

  const handleSubmitDescription = async (content: string) => {
    if (!game) return;
    let playerId = localStorage.getItem('playerId');
    
    // If host is participating without joining as a student
    if (!playerId && user?.uid === game.hostId) {
      playerId = 'host-' + user.uid;
    }
    
    if (!playerId) return;

    setLoading(true);
    try {
      const player = players.find(p => p.id === playerId) || { name: user?.displayName || '교사', difficulty: '상' };

      let aiFeedback = "";
      const currentArtwork = game.roundsData[game.currentRound - 1];
      if (game.aiEnabled !== false && currentArtwork.artworkDescription) {
        aiFeedback = await getFeedback(currentArtwork.artworkDescription, content);
      }

      const keywords = content.split(/\s+/).filter(w => w.length > 1).slice(0, 5);

      await addDoc(collection(db, 'games', game.id, 'submissions'), {
        playerId,
        playerName: player.name,
        content,
        round: game.currentRound,
        aiFeedback,
        keywords,
        createdAt: serverTimestamp(),
      });
    } catch (err: any) {
      console.error("Submission Error:", err);
      setError(`감상평 제출 중 오류가 발생했습니다: ${err.message || '알 수 없는 오류'}`);
    } finally {
      setLoading(false);
    }
  };

  const handleRegenerateFeedback = async (submissionId: string) => {
    if (!game) return;
    const submission = submissions.find(s => s.id === submissionId);
    if (!submission) return;

    setLoading(true);
    try {
      const currentArtwork = game.roundsData[game.currentRound - 1];
      if (currentArtwork.artworkDescription) {
        const aiFeedback = await getFeedback(currentArtwork.artworkDescription, submission.content);
        await updateDoc(doc(db, 'games', game.id, 'submissions', submissionId), {
          aiFeedback
        });
      }
    } catch (err: any) {
      console.error("Regenerate Feedback Error:", err);
      setError(`피드백 재생성 중 오류가 발생했습니다: ${err.message || '알 수 없는 오류'}`);
    } finally {
      setLoading(false);
    }
  };

  const handleVote = async (submissionId: string) => {
    if (!game) return;
    let playerId = localStorage.getItem('playerId');
    if (!playerId && user?.uid === game.hostId) {
      playerId = 'host-' + user.uid;
    }
    if (!playerId) return;

    const votesRef = collection(db, 'games', game.id, 'votes');
    const q = query(votesRef, where('playerId', '==', playerId), where('round', '==', game.currentRound));
    const snapshot = await getDocs(q);

    if (!snapshot.empty) {
      const existingVote = snapshot.docs[0];
      if (existingVote.data().submissionId === submissionId) {
        // Toggle off
        await deleteDoc(doc(db, 'games', game.id, 'votes', existingVote.id));
      } else {
        // Change vote
        await updateDoc(doc(db, 'games', game.id, 'votes', existingVote.id), {
          submissionId
        });
      }
    } else {
      // New vote
      await addDoc(votesRef, {
        playerId,
        submissionId,
        round: game.currentRound,
      });
    }
  };

  const handleScrap = async (artwork: { url: string, title: string, artist: string, year: string, description: string }) => {
    if (!user) {
      setError('스크랩을 하려면 로그인이 필요합니다.');
      return;
    }
    try {
      await addDoc(collection(db, 'scraps'), {
        playerId: user.uid,
        artworkUrl: artwork.url,
        title: artwork.title,
        artist: artwork.artist,
        year: artwork.year,
        description: artwork.description,
        notes: '',
        createdAt: serverTimestamp(),
      });
      setError('작품이 스크랩되었습니다!');
      setTimeout(() => setError(null), 2000);
    } catch (err) {
      console.error(err);
      setError('스크랩에 실패했습니다.');
    }
  };

  const handleNextStep = async () => {
    if (!game) return;
    if (game.status === 'playing') {
      await updateDoc(doc(db, 'games', game.id), { status: 'voting' });
    } else if (game.status === 'voting') {
      // Calculate winner
      const votesSnapshot = await getDocs(collection(db, 'games', game.id, 'votes'));
      const voteCounts: Record<string, number> = {};
      votesSnapshot.docs.forEach(d => {
        const v = d.data();
        if (v.round === game.currentRound) {
          voteCounts[v.submissionId] = (voteCounts[v.submissionId] || 0) + 1;
        }
      });

      let winnerId = "";
      let maxVotes = -1;
      Object.entries(voteCounts).forEach(([id, count]) => {
        if (count > maxVotes) {
          maxVotes = count;
          winnerId = id;
        }
      });

      // Fallback if no votes
      const roundSubmissions = submissions.filter(s => s.round === game.currentRound);
      if (!winnerId && roundSubmissions.length > 0) {
        winnerId = roundSubmissions[0].id;
      }

      const winnerSubmission = submissions.find(s => s.id === winnerId);
      if (winnerSubmission) {
        setLoading(true);
        try {
          const generatedImageUrl = await generateArtworkImage(winnerSubmission.content);
          
          const newRoundsData = [...game.roundsData];
          newRoundsData[game.currentRound - 1] = {
            ...newRoundsData[game.currentRound - 1],
            winningDescription: winnerSubmission.content,
            generatedImageUrl
          };

          await updateDoc(doc(db, 'games', game.id), {
            status: 'result',
            roundsData: newRoundsData
          });

          // Save to Hall of Fame
          await addDoc(collection(db, 'hall_of_fame'), {
            artworkUrl: game.roundsData[game.currentRound - 1].artworkUrl,
            generatedImageUrl,
            description: winnerSubmission.content,
            studentName: winnerSubmission.playerName,
            artworkTitle: game.roundsData[game.currentRound - 1].artworkTitle || '무제',
            createdAt: serverTimestamp()
          });
        } catch (err) {
          console.error(err);
          setError('이미지 생성 중 오류가 발생했습니다.');
        } finally {
          setLoading(false);
        }
      } else {
        setError('제출된 감상평이 없습니다.');
      }
    } else if (game.status === 'result') {
      if (game.currentRound < game.rounds) {
        await updateDoc(doc(db, 'games', game.id), {
          status: 'playing',
          currentRound: game.currentRound + 1
        });
      } else {
        await updateDoc(doc(db, 'games', game.id), { status: 'finished' });
      }
    }
  };

  return (
    <ErrorBoundary>
      <div className="min-h-screen gallery-bg text-[#E4E3E0] font-serif selection:bg-[#5A5A40] selection:text-white">
      {/* Header */}
      <header className="border-b border-white/10 bg-black/40 backdrop-blur-md sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2 cursor-pointer" onClick={() => setView('landing')}>
            <div className="w-8 h-8 bg-[#5A5A40] rounded-lg flex items-center justify-center text-white font-bold shadow-[0_0_15px_rgba(90,90,64,0.5)]">A</div>
            <h1 className="text-xl font-bold tracking-tight text-bright">ACE CANVAS</h1>
          </div>
          <div className="flex items-center gap-4">
            <button onClick={() => setView('hall')} className="text-sm font-medium hover:text-white transition-colors">명예의 전당</button>
            {user && (
              <button onClick={() => setView('scrapbook')} className="text-sm font-medium hover:text-white transition-colors flex items-center gap-1">
                <Bookmark className="w-4 h-4" /> 스크랩북
              </button>
            )}
            {user ? (
              <div className="flex items-center gap-3">
                <span className="text-sm font-medium hidden sm:inline text-bright">{user.displayName}</span>
                <button onClick={() => signOut(auth)} className="p-2 hover:bg-white/10 rounded-full transition-colors">
                  <LogOut className="w-5 h-5" />
                </button>
              </div>
            ) : (
              <button onClick={handleGoogleLogin} className="flex items-center gap-2 px-4 py-2 bg-[#5A5A40] text-white rounded-full text-sm font-medium hover:bg-[#4A4A30] transition-all shadow-lg">
                <LogIn className="w-4 h-4" />
                교사 로그인
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-8">
        <AnimatePresence mode="wait">
          {view === 'landing' && (
            <motion.div 
              key="landing"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="flex flex-col items-center justify-center min-h-[70vh] text-center"
            >
              <div className="spotlight-text mb-8">
                <h2 className="text-5xl sm:text-8xl font-bold tracking-tighter leading-tight">
                  미술을 <span className="text-[#d4af37] italic">더 깊게,</span><br />
                  표현을 <span className="text-[#d4af37] italic">생생하게.</span>
                </h2>
              </div>
              <p className="text-xl text-gray-400 max-w-2xl mb-12 font-light">
                ACE CANVAS는 AI와 함께하는 실시간 미술 감상 게임입니다. 
                작품을 관찰하고 묘사하며, 친구들과 함께 최고의 설명을 찾아보세요.
              </p>
              <div className="flex flex-col sm:flex-row gap-6 w-full max-w-lg">
                <button 
                  onClick={() => setView('student')}
                  className="flex-1 px-8 py-5 bg-[#5A5A40] text-white rounded-2xl text-xl font-bold hover:scale-[1.05] active:scale-[0.95] transition-all shadow-[0_0_30px_rgba(90,90,64,0.3)]"
                >
                  학생으로 참여하기
                </button>
                <button 
                  onClick={() => user ? setView('teacher') : handleGoogleLogin()}
                  className="flex-1 px-8 py-5 bg-transparent border-2 border-[#5A5A40] text-[#5A5A40] rounded-2xl text-xl font-bold hover:bg-[#5A5A40]/10 transition-all"
                >
                  교사로 시작하기
                </button>
              </div>
            </motion.div>
          )}

          {view === 'teacher' && (
            <TeacherDashboard onCreate={handleCreateGame} loading={loading} />
          )}

          {view === 'student' && (
            <StudentJoin 
              playerName={playerNameInput}
              onPlayerNameChange={setPlayerNameInput}
              difficulty={difficultyInput}
              onDifficultyChange={setDifficultyInput}
              onJoin={handleJoinGame}
              loading={loading}
              error={error}
            />
          )}

          {view === 'game' && game && (
            <GameView 
              game={game} 
              players={players} 
              submissions={submissions}
              isHost={user?.uid === game.hostId}
              onStart={handleStartGame}
              onSubmit={handleSubmitDescription}
              onVote={handleVote}
              onNext={handleNextStep}
              handleScrap={handleScrap}
              onRegenerateFeedback={handleRegenerateFeedback}
              loading={loading}
            />
          )}

          {view === 'hall' && (
            <HallOfFame />
          )}

          {view === 'scrapbook' && (
            <Scrapbook scraps={scraps} onScrap={handleScrap} />
          )}
        </AnimatePresence>
      </main>

      {/* Error Toast */}
      {error && (
        <div className="fixed bottom-8 left-1/2 -translate-x-1/2 bg-red-500 text-white px-6 py-3 rounded-full shadow-2xl flex items-center gap-3 animate-bounce">
          <span>{error}</span>
          <button onClick={() => setError(null)} className="font-bold">×</button>
        </div>
      )}
    </div>
    </ErrorBoundary>
  );
}

// --- Sub-components ---

function TeacherDashboard({ onCreate, loading }: { onCreate: (images: string[], aiEnabled: boolean) => void, loading: boolean }) {
  const [images, setImages] = useState<string[]>(['']);
  const [previews, setPreviews] = useState<(string | null)[]>([null]);
  const [aiEnabled, setAiEnabled] = useState(true);

  const resizeImage = (base64Str: string): Promise<string> => {
    return new Promise((resolve) => {
      const img = new Image();
      img.src = base64Str;
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const MAX_WIDTH = 800;
        const MAX_HEIGHT = 800;
        let width = img.width;
        let height = img.height;

        if (width > height) {
          if (width > MAX_WIDTH) {
            height *= MAX_WIDTH / width;
            width = MAX_WIDTH;
          }
        } else {
          if (height > MAX_HEIGHT) {
            width *= MAX_HEIGHT / height;
            height = MAX_HEIGHT;
          }
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.7));
      };
    });
  };

  const handleFileChange = (index: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = async () => {
        const base64 = reader.result as string;
        const resized = await resizeImage(base64);
        
        const newPreviews = [...previews];
        newPreviews[index] = resized;
        setPreviews(newPreviews);
        
        const newImages = [...images];
        newImages[index] = resized;
        setImages(newImages);
      };
      reader.readAsDataURL(file);
    }
  };

  const addRound = () => {
    setImages([...images, '']);
    setPreviews([...previews, null]);
  };

  const removeRound = (index: number) => {
    if (images.length <= 1) return;
    const newImages = images.filter((_, i) => i !== index);
    const newPreviews = previews.filter((_, i) => i !== index);
    setImages(newImages);
    setPreviews(newPreviews);
  };

  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="max-w-3xl mx-auto bg-black/40 p-8 rounded-[40px] shadow-2xl border border-white/10 backdrop-blur-xl"
    >
      <div className="flex items-center justify-between mb-8">
        <h3 className="text-3xl font-bold flex items-center gap-3 text-bright">
          <Plus className="w-8 h-8 text-[#d4af37]" /> 새 전시 준비하기
        </h3>
        <button 
          onClick={addRound}
          className="px-4 py-2 bg-[#d4af37]/10 text-[#d4af37] rounded-xl border border-[#d4af37]/20 font-bold hover:bg-[#d4af37]/20 transition-all flex items-center gap-2"
        >
          <Plus className="w-4 h-4" /> 라운드 추가
        </button>
      </div>

      <div className="space-y-8">
        <div className={`p-6 rounded-3xl border transition-all duration-500 ${aiEnabled ? 'bg-[#d4af37]/10 border-[#d4af37]/30 shadow-[0_0_20px_rgba(212,175,55,0.1)]' : 'bg-white/5 border-white/10 opacity-60'} flex items-center justify-between`}>
          <div className="flex items-center gap-4">
            <div className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-colors ${aiEnabled ? 'bg-[#d4af37] text-black' : 'bg-white/10 text-gray-400'}`}>
              <Sparkles className={aiEnabled ? "animate-pulse" : ""} />
            </div>
            <div>
              <h4 className="font-bold text-bright flex items-center gap-2">
                AI 도슨트 감상 가이드
              </h4>
              <p className="text-xs text-gray-400 mt-1">학생들의 감상평에 AI가 실시간으로 조언을 해줍니다. {aiEnabled ? "(활성화됨)" : "(비활성화됨)"}</p>
            </div>
          </div>
          <button 
            onClick={() => setAiEnabled(!aiEnabled)}
            className={`w-16 h-9 rounded-full relative transition-all duration-300 ${aiEnabled ? 'bg-[#d4af37]' : 'bg-gray-600'}`}
          >
            <div className={`absolute top-1.5 w-6 h-6 bg-white rounded-full shadow-lg transition-all duration-300 ${aiEnabled ? 'left-8.5' : 'left-1.5'}`} />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {images.map((_, index) => (
            <div key={index} className="space-y-4 p-6 bg-white/5 rounded-3xl border border-white/10 relative group">
              <div className="flex justify-between items-center">
                <span className="text-sm font-bold text-[#d4af37] uppercase tracking-widest">{index + 1} 라운드</span>
                {images.length > 1 && (
                  <button 
                    onClick={() => removeRound(index)}
                    className="p-2 text-gray-500 hover:text-red-500 transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
              
              <div className="relative group/upload">
                <input 
                  type="file" 
                  accept="image/*" 
                  onChange={(e) => handleFileChange(index, e)}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                />
                <div className={cn(
                  "museum-frame rounded-2xl p-8 flex flex-col items-center justify-center gap-3 transition-all group-hover/upload:border-[#d4af37]/50",
                  previews[index] && "p-0 overflow-hidden"
                )}>
                  {previews[index] ? (
                    <img src={previews[index]!} alt={`Preview ${index}`} className="w-full h-48 object-contain" referrerPolicy="no-referrer" />
                  ) : (
                    <>
                      <ImageIcon className="w-10 h-10 text-gray-600" />
                      <p className="text-gray-500 text-sm font-medium text-center">작품 업로드</p>
                    </>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>

        <button 
          onClick={() => onCreate(images.filter(img => img !== ''), aiEnabled)}
          disabled={images.every(img => img === '') || loading}
          className="w-full py-5 bg-[#5A5A40] text-white rounded-2xl text-xl font-bold disabled:opacity-50 disabled:cursor-not-allowed hover:bg-[#4A4A30] transition-all flex items-center justify-center gap-3 shadow-xl"
        >
          {loading ? <RefreshCw className="w-6 h-6 animate-spin" /> : <Play className="w-6 h-6" />}
          {images.filter(img => img !== '').length}개 작품으로 전시 시작하기
        </button>
      </div>
    </motion.div>
  );
}

function StudentJoin({ playerName, onPlayerNameChange, difficulty, onDifficultyChange, onJoin, loading, error }: any) {
  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="max-w-md mx-auto bg-black/40 p-10 rounded-[40px] shadow-2xl border border-white/10 backdrop-blur-xl"
    >
      <h3 className="text-3xl font-bold mb-8 flex items-center gap-3 text-bright">
        <Users className="w-8 h-8 text-[#d4af37]" /> 갤러리 입장
      </h3>
      <div className="space-y-6">
        <div>
          <label className="block text-sm font-bold mb-3 text-gray-400 uppercase tracking-widest">닉네임</label>
          <input 
            type="text" 
            value={playerName}
            onChange={(e) => onPlayerNameChange(e.target.value)}
            placeholder="이름을 입력하세요"
            className="w-full px-6 py-4 bg-white/5 border border-white/10 rounded-2xl text-white focus:outline-none focus:ring-2 focus:ring-[#d4af37]/50 transition-all text-lg"
          />
        </div>
        <div>
          <label className="block text-sm font-bold mb-3 text-gray-400 uppercase tracking-widest">난이도 설정</label>
          <div className="flex gap-3">
            {['하', '중', '상'].map((d: any) => (
              <button 
                key={d}
                onClick={() => onDifficultyChange(d)}
                className={cn(
                  "flex-1 py-3 rounded-xl font-bold border-2 transition-all",
                  difficulty === d ? "bg-[#d4af37] text-black border-[#d4af37]" : "bg-white/5 text-gray-500 border-white/10"
                )}
              >
                {d}
              </button>
            ))}
          </div>
        </div>
        <button 
          onClick={onJoin}
          disabled={!playerName || loading}
          className="w-full py-5 bg-[#5A5A40] text-white rounded-2xl text-xl font-bold disabled:opacity-50 hover:scale-[1.02] transition-all shadow-xl mt-4"
        >
          {loading ? '입장 중...' : '갤러리 참여하기'}
        </button>
        <p className="text-center text-xs text-gray-500 mt-4">입장 코드가 없어도 최근 전시로 자동 연결됩니다.</p>
      </div>
    </motion.div>
  );
}

function GameView({ game, players, submissions, isHost, onStart, onSubmit, onVote, onNext, handleScrap, onRegenerateFeedback, loading }: any) {
  const playerId = localStorage.getItem('playerId') || (isHost ? 'host-' + auth.currentUser?.uid : null);
  const userSubmission = submissions.find(s => s.playerId === playerId && s.round === game.currentRound);
  const hasSubmitted = !!userSubmission;
  
  const [votes, setVotes] = useState<any[]>([]);
  useEffect(() => {
    const unsub = onSnapshot(collection(db, 'games', game.id, 'votes'), (snapshot) => {
      setVotes(snapshot.docs.map(d => d.data()).filter(v => v.round === game.currentRound));
    }, (error) => handleFirestoreError(error, OperationType.GET, `games/${game.id}/votes`));
    return () => unsub();
  }, [game.id, game.currentRound]);

  const hasVoted = votes.some(v => v.playerId === playerId);

  if (game.status === 'lobby') {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-12">
        <div className="bg-black/40 p-10 rounded-[40px] shadow-2xl border border-white/10 backdrop-blur-xl flex flex-col items-center text-center">
          <h3 className="text-4xl font-bold mb-4 text-bright">전시 대기실</h3>
          <p className="text-gray-400 mb-10">관람객이 모두 모이면 전시를 시작합니다</p>
          
          <div className="bg-white/5 p-10 rounded-[30px] mb-10 w-full border border-white/5">
            <div className="text-sm font-bold text-gray-500 uppercase tracking-widest mb-4">입장 코드</div>
            <div className="text-7xl font-black tracking-tighter text-[#d4af37] mb-8 drop-shadow-[0_0_20px_rgba(212,175,55,0.4)]">{game.joinCode}</div>
            <div className="flex justify-center p-4 bg-white rounded-2xl">
              <QRCodeSVG value={`${window.location.origin}?code=${game.joinCode}`} size={180} />
            </div>
          </div>

          {isHost && (
            <button 
              onClick={onStart}
              disabled={players.length === 0}
              className="w-full py-5 bg-[#5A5A40] text-white rounded-2xl text-xl font-bold hover:bg-[#4A4A30] disabled:opacity-50 transition-all flex items-center justify-center gap-3 shadow-2xl"
            >
              <Play className="w-6 h-6" /> 전시 시작
            </button>
          )}
        </div>

        <div className="bg-black/40 p-10 rounded-[40px] shadow-2xl border border-white/10 backdrop-blur-xl">
          <h3 className="text-2xl font-bold mb-8 flex items-center gap-3 text-bright">
            <Users className="w-7 h-7 text-[#d4af37]" /> 참여 관람객 ({players.length})
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
            {players.map((p: any) => (
              <motion.div 
                key={p.id}
                initial={{ scale: 0.8, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                className="bg-white/5 p-5 rounded-2xl text-center font-bold border border-white/5 text-bright"
              >
                {p.name} <span className="text-[10px] text-gray-500 block">{p.difficulty}</span>
              </motion.div>
            ))}
            {players.length === 0 && (
              <div className="col-span-full py-20 text-center text-gray-500 italic">
                아직 입장한 관람객이 없습니다
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (game.status === 'playing') {
    const currentArtwork = game.roundsData[game.currentRound - 1];
    const allKeywords = submissions.filter(s => s.round === game.currentRound).flatMap(s => s.keywords || []);
    const keywordCounts: Record<string, number> = {};
    allKeywords.forEach(k => keywordCounts[k] = (keywordCounts[k] || 0) + 1);
    const topKeywords = Object.entries(keywordCounts).sort((a, b) => b[1] - a[1]).slice(0, 10);

    return (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-start">
        <div className="space-y-8 lg:sticky lg:top-24">
          <div className="museum-frame gold-frame rounded-2xl overflow-hidden relative group">
            <img src={currentArtwork.artworkUrl} alt="Artwork" className="w-full h-auto" referrerPolicy="no-referrer" />
            <button 
              onClick={() => handleScrap({
                url: currentArtwork.artworkUrl,
                title: currentArtwork.artworkTitle || '',
                artist: currentArtwork.artworkArtist || '',
                year: currentArtwork.artworkYear || '',
                description: currentArtwork.artworkDescription || ''
              })}
              className="absolute top-4 right-4 p-4 bg-[#d4af37] text-black rounded-full opacity-0 group-hover:opacity-100 transition-all shadow-xl hover:scale-110 active:scale-95 z-20"
              title="스크랩북에 저장"
            >
              <Bookmark className="w-6 h-6" />
            </button>
          </div>
          <div className="bg-[#5A5A40] text-white p-8 rounded-[30px] shadow-2xl relative overflow-hidden">
            <div className="absolute top-0 right-0 w-32 h-32 bg-white/10 rounded-full -mr-16 -mt-16 blur-3xl"></div>
            <div className="flex justify-between items-center mb-6 relative z-10">
              <span className="text-sm font-bold uppercase tracking-widest opacity-80">Round {game.currentRound} / {game.rounds}</span>
              <span className="px-4 py-1 bg-white/20 rounded-full text-xs font-bold">작품 감상 중</span>
            </div>
            <h3 className="text-2xl font-bold relative z-10 leading-snug">작품을 자세히 관찰하고<br />당신의 언어로 묘사해보세요.</h3>
          </div>
        </div>

        <div className="bg-black/40 p-10 rounded-[40px] shadow-2xl border border-white/10 backdrop-blur-xl min-h-[600px] flex flex-col">
          {hasSubmitted ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center space-y-6">
              <div className="w-24 h-24 bg-[#5A5A40]/20 text-[#5A5A40] rounded-full flex items-center justify-center shadow-[0_0_30px_rgba(90,90,64,0.2)]">
                <Send className="w-12 h-12" />
              </div>
              <h3 className="text-3xl font-bold text-bright">제출 완료!</h3>
              <p className="text-gray-400">다른 관람객들의 감상이 모일 때까지<br />작품을 더 깊이 감상해보세요.</p>
              {userSubmission?.aiFeedback && (
                <motion.div 
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="mt-10 p-8 bg-white/5 text-gray-300 rounded-[30px] text-left border border-white/10 relative"
                >
                  <div className="absolute -top-4 left-8 px-4 py-1 bg-[#d4af37] text-black text-xs font-black rounded-full uppercase tracking-tighter">AI 도슨트의 조언</div>
                  <p className="text-lg leading-relaxed italic">
                    "{userSubmission.aiFeedback}"
                  </p>
                  {(userSubmission.aiFeedback.includes('오류') || userSubmission.aiFeedback.includes('실패') || userSubmission.aiFeedback.includes('없습니다')) && (
                    <button 
                      onClick={() => onRegenerateFeedback(userSubmission.id)}
                      className="mt-4 flex items-center gap-2 text-xs text-[#d4af37] hover:underline"
                    >
                      <RefreshCw className="w-3 h-3" /> 피드백 다시 받기
                    </button>
                  )}
                </motion.div>
              )}
            </div>
          ) : (
            <SubmissionForm onSubmit={onSubmit} />
          )}

          {isHost && (
            <div className="mt-12 pt-12 border-t border-white/10 space-y-8">
              <div className="flex items-center justify-between">
                <h3 className="text-xl font-bold text-[#d4af37] uppercase tracking-widest">관리자 대시보드</h3>
                <span className="px-3 py-1 bg-white/10 rounded-full text-xs text-gray-400">호스트 전용</span>
              </div>
              
              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                <div>
                  <h4 className="text-sm font-bold mb-4 text-gray-500 uppercase tracking-widest">제출 현황</h4>
                  <div className="grid grid-cols-2 gap-3">
                    {players.map((p: any) => {
                      const submitted = submissions.some(s => s.playerId === p.id && s.round === game.currentRound);
                      return (
                        <div key={p.id} className={cn(
                          "flex items-center justify-between p-3 rounded-xl border text-sm transition-all",
                          submitted ? "bg-[#5A5A40]/20 border-[#5A5A40]/50 text-white" : "bg-white/5 border-white/5 text-gray-500"
                        )}>
                          <span className="font-bold truncate max-w-[80px]">{p.name}</span>
                          {submitted ? <Send className="w-3 h-3" /> : <RefreshCw className="w-3 h-3 animate-spin" />}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {topKeywords.length > 0 && (
                  <div>
                    <h4 className="text-sm font-bold mb-4 text-gray-500 uppercase tracking-widest">실시간 키워드</h4>
                    <div className="flex flex-wrap gap-2">
                      {topKeywords.map(([k, count]) => (
                        <span key={k} className="px-2 py-1 bg-[#d4af37]/10 text-[#d4af37] rounded-lg text-xs font-bold border border-[#d4af37]/20">
                          {k} ({count})
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <button 
                onClick={onNext}
                className="w-full py-5 bg-[#5A5A40] text-white rounded-2xl text-xl font-bold hover:bg-[#4A4A30] transition-all flex items-center justify-center gap-3 shadow-2xl"
              >
                투표 단계로 이동 <ArrowRight className="w-6 h-6" />
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (game.status === 'voting') {
    const roundSubmissions = submissions.filter(s => s.round === game.currentRound);
    return (
      <div className="space-y-10">
        <div className="text-center max-w-2xl mx-auto">
          <h3 className="text-4xl font-bold mb-4 text-bright">최고의 감상평을 찾아라</h3>
          <p className="text-gray-400">작품을 가장 구체적이고 예술적으로 표현한 글에 하트를 눌러주세요!</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
          {roundSubmissions.map((s: any) => {
            const voteCount = votes.filter(v => v.submissionId === s.id).length;
            const myVote = votes.find(v => v.submissionId === s.id && v.playerId === playerId);
            
            return (
              <motion.div 
                key={s.id}
                whileHover={{ y: -10 }}
                className={cn(
                  "bg-black/40 p-8 rounded-[30px] shadow-2xl border-2 transition-all flex flex-col justify-between backdrop-blur-md relative group",
                  myVote ? "border-[#d4af37] bg-[#d4af37]/5" : "border-white/5"
                )}
              >
                <div className="mb-8">
                  <div className="flex justify-between items-center mb-4">
                    <div className="w-8 h-8 bg-white/5 rounded-full flex items-center justify-center">
                      <Send className="w-4 h-4 text-gray-500" />
                    </div>
                    <button 
                      onClick={() => onVote(s.id)}
                      className="flex items-center gap-1 text-[#d4af37] hover:scale-110 transition-transform"
                    >
                      <Heart className={cn("w-6 h-6", voteCount > 0 && "fill-current")} />
                    </button>
                  </div>
                  <p className="text-xl leading-relaxed italic text-bright cursor-pointer" onClick={() => onVote(s.id)}>"{s.content}"</p>
                </div>
                
                <button 
                  onClick={() => onVote(s.id)}
                  disabled={!isHost && hasVoted && !myVote}
                  className={cn(
                    "w-full py-4 rounded-2xl font-bold transition-all flex items-center justify-center gap-2 border",
                    myVote ? "bg-[#d4af37] text-black border-[#d4af37]" : "bg-white/5 text-gray-400 hover:bg-white/10 border-white/10"
                  )}
                >
                  <Heart className={cn("w-5 h-5", myVote && "fill-current")} />
                  {myVote ? '좋아요 완료' : '좋아요'}
                </button>
                
                {isHost && (
                  <div className="flex items-center justify-between text-sm font-bold pt-6 border-t border-white/5">
                    <span className="text-gray-500">{s.playerName}</span>
                  </div>
                )}
              </motion.div>
            );
          })}
        </div>

        {isHost && (
          <div className="flex justify-center">
            <button 
              onClick={onNext}
              disabled={loading}
              className="px-16 py-5 bg-[#5A5A40] text-white rounded-2xl text-xl font-bold hover:bg-[#4A4A30] transition-all flex items-center justify-center gap-3 shadow-2xl"
            >
              {loading ? <RefreshCw className="w-6 h-6 animate-spin" /> : <Trophy className="w-6 h-6" />}
              결과 확인 및 AI 이미지 생성
            </button>
          </div>
        )}
      </div>
    );
  }

  if (game.status === 'result') {
    const currentArtwork = game.roundsData[game.currentRound - 1];
    return (
      <div className="space-y-12">
        <div className="text-center max-w-3xl mx-auto">
          <div className="inline-block px-4 py-1 bg-[#d4af37] text-black text-xs font-black rounded-full mb-4 uppercase tracking-widest">Winning Description</div>
          <h3 className="text-5xl font-bold mb-6 text-bright">이번 전시 최고의 감상!</h3>
          <div className="museum-frame rounded-2xl p-8 bg-white/5 backdrop-blur-md">
            <p className="text-2xl text-gray-300 italic leading-relaxed">"{currentArtwork.winningDescription}"</p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-12">
          <div className="space-y-6">
            <div className="text-sm font-bold uppercase tracking-widest text-gray-500 text-center">원본 작품</div>
            <div className="museum-frame gold-frame rounded-2xl overflow-hidden relative group">
              <img src={currentArtwork.artworkUrl} alt="Original" className="w-full h-auto" referrerPolicy="no-referrer" />
              <button 
                onClick={() => handleScrap({
                  url: currentArtwork.artworkUrl,
                  title: currentArtwork.artworkTitle || '',
                  artist: currentArtwork.artworkArtist || '',
                  year: currentArtwork.artworkYear || '',
                  description: currentArtwork.artworkDescription || ''
                })}
                className="absolute top-4 right-4 p-4 bg-[#d4af37] text-black rounded-full opacity-0 group-hover:opacity-100 transition-all shadow-xl hover:scale-110 active:scale-95"
                title="스크랩북에 저장"
              >
                <Bookmark className="w-6 h-6" />
              </button>
            </div>
            <div className="bg-black/40 p-8 rounded-3xl border border-white/10 space-y-4">
              <div className="flex justify-between items-start">
                <div>
                  <h4 className="text-2xl font-bold text-bright">{currentArtwork.artworkTitle}</h4>
                  <p className="text-[#d4af37] font-medium">{currentArtwork.artworkArtist}, {currentArtwork.artworkYear}</p>
                </div>
              </div>
              <p className="text-gray-400 text-sm leading-relaxed">{currentArtwork.artworkDescription}</p>
            </div>
          </div>
          <div className="space-y-6">
            <div className="text-sm font-bold uppercase tracking-widest text-[#d4af37] text-center">AI가 재해석한 작품</div>
            <div className="museum-frame gold-frame rounded-2xl overflow-hidden">
              {currentArtwork.generatedImageUrl ? (
                <img src={currentArtwork.generatedImageUrl} alt="AI Generated" className="w-full h-auto" referrerPolicy="no-referrer" />
              ) : (
                <div className="w-full aspect-square bg-white/5 rounded-2xl flex flex-col items-center justify-center text-gray-500 gap-6">
                  <RefreshCw className="w-16 h-16 animate-spin text-[#d4af37]" />
                  <p className="font-bold text-xl">AI가 묘사를 바탕으로<br />작품을 그리고 있습니다...</p>
                </div>
              )}
              <div className="p-6 bg-black/60 backdrop-blur-md border-t border-white/10">
                <p className="text-gray-400 text-sm italic">"관람객의 묘사를 바탕으로 AI가 생성한 이미지입니다."</p>
              </div>
            </div>
          </div>
        </div>

        {isHost && (
          <div className="flex justify-center">
            <button 
              onClick={onNext}
              className="px-16 py-5 bg-[#5A5A40] text-white rounded-2xl text-xl font-bold hover:bg-[#4A4A30] transition-all flex items-center justify-center gap-3 shadow-2xl"
            >
              {game.currentRound < game.rounds ? '다음 전시로 이동' : '전시 종료'} <ArrowRight className="w-6 h-6" />
            </button>
          </div>
        )}
      </div>
    );
  }

  if (game.status === 'finished') {
    return (
      <div className="max-w-4xl mx-auto text-center space-y-12 py-12">
        <div className="w-32 h-32 bg-[#d4af37]/20 text-[#d4af37] rounded-full flex items-center justify-center mx-auto shadow-[0_0_50px_rgba(212,175,55,0.3)]">
          <Trophy className="w-16 h-16" />
        </div>
        <div className="space-y-4">
          <h3 className="text-6xl font-bold text-bright">전시 종료</h3>
          <p className="text-2xl text-gray-400 font-light">모든 작품 감상이 끝났습니다. 당신의 감수성이 한 층 더 깊어졌기를 바랍니다.</p>
        </div>
        
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          <div className="bg-black/40 p-10 rounded-[40px] shadow-2xl border border-white/10 backdrop-blur-xl">
            <h4 className="text-2xl font-bold mb-8 text-bright flex items-center gap-3 justify-center">
              <Trophy className="w-6 h-6 text-[#d4af37]" /> 최종 스코어보드
            </h4>
            <div className="space-y-4">
              {players.sort((a, b) => b.score - a.score).map((p, i) => (
                <div key={p.id} className="flex items-center justify-between p-5 bg-white/5 rounded-2xl border border-white/5">
                  <div className="flex items-center gap-4">
                    <span className={cn(
                      "w-10 h-10 rounded-full flex items-center justify-center font-bold text-lg shadow-xl",
                      i === 0 ? "bg-[#d4af37] text-black" : "bg-white/10 text-white"
                    )}>{i + 1}</span>
                    <span className="font-bold text-xl text-bright">{p.name}</span>
                  </div>
                  <span className="text-[#d4af37] font-black text-2xl">{p.score}점</span>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-black/40 p-10 rounded-[40px] shadow-2xl border border-white/10 backdrop-blur-xl">
            <h4 className="text-2xl font-bold mb-8 text-bright flex items-center gap-3 justify-center">
              <RefreshCw className="w-6 h-6 text-[#d4af37]" /> 성장 리포트
            </h4>
            <div className="space-y-6 text-left">
              <div className="p-6 bg-white/5 rounded-2xl border border-white/5">
                <div className="text-sm font-bold text-gray-500 uppercase tracking-widest mb-2">가장 많이 사용한 키워드</div>
                <div className="flex flex-wrap gap-2">
                  {Array.from(new Set(submissions.filter(s => s.playerId === playerId).flatMap(s => s.keywords || []))).slice(0, 5).map(k => (
                    <span key={k} className="px-3 py-1 bg-[#5A5A40]/30 text-[#5A5A40] rounded-full text-sm font-bold border border-[#5A5A40]/30">{k}</span>
                  ))}
                </div>
              </div>
              <div className="p-6 bg-white/5 rounded-2xl border border-white/5">
                <div className="text-sm font-bold text-gray-500 uppercase tracking-widest mb-2">AI 도슨트의 총평</div>
                <p className="text-gray-400 text-sm leading-relaxed italic">
                  "작품의 세부적인 묘사가 매우 뛰어납니다. 특히 색채에 대한 감수성이 돋보이며, 다음 전시에서는 구도에 더 집중해보면 좋을 것 같습니다."
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="space-y-8">
          <h4 className="text-2xl font-bold text-bright flex items-center gap-3 justify-center">
            <Bookmark className="w-6 h-6 text-[#d4af37]" /> 이번 전시 작품들 스크랩하기
          </h4>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
            {game.roundsData.map((rd: any, i: number) => (
              <div key={i} className="museum-frame rounded-2xl overflow-hidden relative group aspect-[4/3] bg-white/5 border border-white/10">
                <img src={rd.artworkUrl} alt={`Artwork ${i+1}`} className="w-full h-full object-cover transition-transform group-hover:scale-110" referrerPolicy="no-referrer" />
                <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                  <button 
                    onClick={() => handleScrap({
                      url: rd.artworkUrl,
                      title: rd.artworkTitle || '',
                      artist: rd.artworkArtist || '',
                      year: rd.artworkYear || '',
                      description: rd.artworkDescription || ''
                    })}
                    className="p-4 bg-[#d4af37] text-black rounded-full shadow-2xl hover:scale-110 transition-transform"
                  >
                    <Bookmark className="w-6 h-6" />
                  </button>
                </div>
                <div className="absolute bottom-2 left-2 px-2 py-0.5 bg-black/60 backdrop-blur-md rounded text-[10px] font-bold text-white uppercase">Round {i+1}</div>
              </div>
            ))}
          </div>
        </div>

        <button 
          onClick={() => window.location.reload()}
          className="px-12 py-5 bg-[#5A5A40] text-white rounded-2xl font-bold hover:scale-105 transition-all shadow-2xl text-xl"
        >
          갤러리 메인으로 돌아가기
        </button>
      </div>
    );
  }

  return null;
}

function SubmissionForm({ onSubmit }: { onSubmit: (content: string) => void }) {
  const [content, setContent] = useState('');
  const [loading, setLoading] = useState(false);

  const questions = [
    "무엇이 가장 먼저 보이나요?",
    "어떤 색이 많이 사용되었나요?",
    "작품 속 인물의 기분은 어떤가요?",
    "이 장면은 어떤 이야기를 담고 있을까요?"
  ];

  const handleSubmit = async () => {
    if (content.length < 10) return;
    setLoading(true);
    await onSubmit(content);
    setLoading(false);
  };

  return (
    <div className="space-y-10">
      <div className="space-y-6">
        <div className="flex items-center gap-3 text-[#d4af37]">
          <div className="w-10 h-10 rounded-full bg-[#d4af37]/10 flex items-center justify-center">
            <ImageIcon className="w-5 h-5" />
          </div>
          <h4 className="text-xl font-bold text-bright">작품 묘사하기</h4>
        </div>
        
        <div className="grid grid-cols-1 gap-6">
          <div className="space-y-4">
            <label className="text-sm font-bold text-gray-500 uppercase tracking-widest">감상 가이드</label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {questions.map((q, i) => (
                <div key={i} className="p-4 bg-white/5 rounded-2xl border border-white/5 text-sm text-gray-400 italic hover:bg-white/10 transition-colors cursor-default">
                  {q}
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-4">
            <label className="text-sm font-bold text-gray-500 uppercase tracking-widest">당신의 감상평 (최소 10자)</label>
            <div className="relative group">
              <div className="absolute -inset-1 bg-gradient-to-r from-[#d4af37]/20 to-[#8a6d3b]/20 rounded-[30px] blur opacity-25 group-focus-within:opacity-100 transition duration-1000"></div>
              <textarea 
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="작품의 색채, 구도, 분위기, 그리고 당신의 느낌을 자유롭게 적어주세요..."
                className="relative w-full h-64 p-8 bg-black/60 border border-white/10 rounded-[30px] text-white focus:outline-none focus:ring-2 focus:ring-[#d4af37]/50 transition-all resize-none text-lg leading-relaxed placeholder:text-gray-600"
              />
            </div>
            <button 
              onClick={handleSubmit}
              disabled={content.length < 10 || loading}
              className="w-full py-6 bg-[#5A5A40] text-white rounded-2xl text-2xl font-bold disabled:opacity-50 hover:bg-[#4A4A30] transition-all flex items-center justify-center gap-4 shadow-2xl group"
            >
              {loading ? <RefreshCw className="w-8 h-8 animate-spin" /> : <Send className="w-8 h-8 group-hover:translate-x-1 group-hover:-translate-y-1 transition-transform" />}
              감상평 제출하기
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function Scrapbook({ scraps, onScrap }: { scraps: Scrap[], onScrap: any }) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const [newScrap, setNewScrap] = useState({
    url: '',
    title: '',
    artist: '',
    year: '',
    description: ''
  });

  const handleSaveNotes = async (id: string) => {
    try {
      await updateDoc(doc(db, 'scraps', id), { notes });
      setEditingId(null);
    } catch (err) {
      console.error(err);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('이 작품을 스크랩북에서 삭제할까요?')) return;
    try {
      await deleteDoc(doc(db, 'scraps', id));
    } catch (err) {
      console.error(err);
    }
  };

  const handleAddCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newScrap.url || !newScrap.title) return;
    await onScrap(newScrap);
    setNewScrap({ url: '', title: '', artist: '', year: '', description: '' });
    setShowAddForm(false);
  };

  return (
    <motion.div 
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-12"
    >
      <div className="flex flex-col md:flex-row justify-between items-center gap-6">
        <div className="text-left space-y-2">
          <h3 className="text-5xl font-bold text-bright">나의 스크랩북</h3>
          <p className="text-gray-400">감명 깊었던 작품들을 모아보세요.</p>
        </div>
        <button 
          onClick={() => setShowAddForm(!showAddForm)}
          className="px-8 py-4 bg-[#d4af37] text-black rounded-2xl font-bold flex items-center gap-2 hover:scale-105 transition-transform shadow-xl"
        >
          <Plus className="w-5 h-5" /> 직접 추가하기
        </button>
      </div>

      <AnimatePresence>
        {showAddForm && (
          <motion.div 
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <form onSubmit={handleAddCustom} className="bg-black/40 p-8 rounded-[40px] border border-[#d4af37]/30 backdrop-blur-xl space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-2">
                  <label className="text-xs font-bold text-gray-500 uppercase tracking-widest">이미지 URL</label>
                  <input 
                    type="url" 
                    required
                    value={newScrap.url}
                    onChange={e => setNewScrap({...newScrap, url: e.target.value})}
                    className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white focus:outline-none focus:ring-1 focus:ring-[#d4af37]"
                    placeholder="https://..."
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-xs font-bold text-gray-500 uppercase tracking-widest">작품 제목</label>
                  <input 
                    type="text" 
                    required
                    value={newScrap.title}
                    onChange={e => setNewScrap({...newScrap, title: e.target.value})}
                    className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white focus:outline-none focus:ring-1 focus:ring-[#d4af37]"
                    placeholder="작품 제목"
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-xs font-bold text-gray-500 uppercase tracking-widest">작가</label>
                  <input 
                    type="text" 
                    value={newScrap.artist}
                    onChange={e => setNewScrap({...newScrap, artist: e.target.value})}
                    className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white focus:outline-none focus:ring-1 focus:ring-[#d4af37]"
                    placeholder="작가 이름"
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-xs font-bold text-gray-500 uppercase tracking-widest">제작 연도</label>
                  <input 
                    type="text" 
                    value={newScrap.year}
                    onChange={e => setNewScrap({...newScrap, year: e.target.value})}
                    className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white focus:outline-none focus:ring-1 focus:ring-[#d4af37]"
                    placeholder="예: 1889"
                  />
                </div>
              </div>
              <div className="space-y-2">
                <label className="text-xs font-bold text-gray-500 uppercase tracking-widest">작품 설명</label>
                <textarea 
                  value={newScrap.description}
                  onChange={e => setNewScrap({...newScrap, description: e.target.value})}
                  className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white focus:outline-none focus:ring-1 focus:ring-[#d4af37] h-24 resize-none"
                  placeholder="작품에 대한 간단한 설명을 적어주세요."
                />
              </div>
              <div className="flex gap-4">
                <button type="submit" className="flex-1 py-4 bg-[#d4af37] text-black rounded-xl font-bold">추가 완료</button>
                <button type="button" onClick={() => setShowAddForm(false)} className="flex-1 py-4 bg-white/5 text-gray-400 rounded-xl font-bold">취소</button>
              </div>
            </form>
          </motion.div>
        )}
      </AnimatePresence>

      {scraps.length === 0 ? (
        <div className="text-center py-20 bg-black/40 rounded-[40px] border border-white/10">
          <Bookmark className="w-16 h-16 text-gray-600 mx-auto mb-4" />
          <p className="text-gray-500 text-xl">아직 스크랩한 작품이 없습니다.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-12">
          {scraps.map((s) => (
            <div key={s.id} className="space-y-6">
              <div className="museum-frame gold-frame rounded-2xl overflow-hidden relative group">
                <img src={s.artworkUrl} alt={s.title} className="w-full h-auto" referrerPolicy="no-referrer" />
                <button 
                  onClick={() => handleDelete(s.id)}
                  className="absolute top-4 right-4 p-3 bg-red-500/80 text-white rounded-full opacity-0 group-hover:opacity-100 transition-opacity"
                >
                  <Trash2 className="w-5 h-5" />
                </button>
              </div>
              <div className="bg-black/40 p-8 rounded-3xl border border-white/10 space-y-4">
                <div>
                  <h4 className="text-2xl font-bold text-bright">{s.title}</h4>
                  <p className="text-[#d4af37]">{s.artist}, {s.year}</p>
                </div>
                <p className="text-gray-400 text-sm leading-relaxed">{s.description}</p>
                
                <div className="pt-6 border-t border-white/5 space-y-4">
                  <div className="flex justify-between items-center">
                    <label className="text-xs font-bold text-gray-500 uppercase tracking-widest">나의 메모</label>
                    {editingId !== s.id && (
                      <button 
                        onClick={() => {
                          setEditingId(s.id);
                          setNotes(s.notes);
                        }}
                        className="text-xs text-[#d4af37] hover:underline"
                      >
                        수정하기
                      </button>
                    )}
                  </div>
                  {editingId === s.id ? (
                    <div className="space-y-3">
                      <textarea 
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        className="w-full p-4 bg-white/5 border border-white/10 rounded-xl text-white focus:outline-none focus:ring-1 focus:ring-[#d4af37] resize-none h-24"
                        placeholder="작품에 대한 나만의 생각을 적어보세요..."
                      />
                      <div className="flex gap-2">
                        <button 
                          onClick={() => handleSaveNotes(s.id)}
                          className="flex-1 py-2 bg-[#d4af37] text-black rounded-lg font-bold text-sm"
                        >
                          저장
                        </button>
                        <button 
                          onClick={() => setEditingId(null)}
                          className="flex-1 py-2 bg-white/5 text-gray-400 rounded-lg font-bold text-sm"
                        >
                          취소
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="text-gray-300 italic">
                      {s.notes || "메모가 없습니다. 작품을 보고 느낀 점을 기록해보세요."}
                    </p>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </motion.div>
  );
}

function HallOfFame() {
  const [entries, setEntries] = useState<any[]>([]);

  useEffect(() => {
    const q = query(collection(db, 'hall_of_fame'), orderBy('createdAt', 'desc'), limit(12));
    const unsub = onSnapshot(q, (snapshot) => {
      setEntries(snapshot.docs.map(d => ({ id: d.id, ...d.data() })));
    }, (error) => handleFirestoreError(error, OperationType.GET, 'hall_of_fame'));
    return () => unsub();
  }, []);

  return (
    <motion.div 
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-12 py-12"
    >
      <div className="text-center space-y-4">
        <h3 className="text-6xl font-black text-bright tracking-tighter">명예의 전당</h3>
        <p className="text-xl text-gray-400 font-light">역대 최고의 감상평과 AI가 재해석한 명작들입니다.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-16">
        {entries.map((e: any) => (
          <motion.div 
            key={e.id} 
            whileHover={{ y: -10 }}
            className="museum-frame rounded-[40px] overflow-hidden bg-black/40 backdrop-blur-xl border border-white/10 shadow-2xl group"
          >
            <div className="grid grid-cols-2 gap-1 p-1 bg-white/5">
              <div className="relative aspect-[4/5] overflow-hidden">
                <img src={e.artworkUrl} alt="Original" className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-110" referrerPolicy="no-referrer" />
                <div className="absolute inset-0 bg-black/20"></div>
                <div className="absolute top-4 left-4 px-3 py-1 bg-black/60 backdrop-blur-md text-[10px] font-bold text-white rounded-full uppercase tracking-widest">Original</div>
              </div>
              <div className="relative aspect-[4/5] overflow-hidden">
                <img src={e.generatedImageUrl} alt="AI Generated" className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-110" referrerPolicy="no-referrer" />
                <div className="absolute inset-0 bg-black/20"></div>
                <div className="absolute top-4 left-4 px-3 py-1 bg-[#d4af37] text-black text-[10px] font-bold rounded-full uppercase tracking-widest">AI Interpretation</div>
              </div>
            </div>
            <div className="p-10 space-y-8">
              <div className="space-y-2">
                <h4 className="text-sm font-bold text-[#d4af37] uppercase tracking-[0.2em]">Winning Description</h4>
                <p className="text-2xl text-gray-200 italic leading-relaxed font-serif">"{e.description}"</p>
              </div>
              
              <div className="pt-8 border-t border-white/10 flex justify-between items-end">
                <div className="space-y-1">
                  <div className="text-xs text-gray-500 font-bold uppercase tracking-widest">Artist of Description</div>
                  <div className="text-xl font-bold text-bright">{e.studentName} <span className="text-sm font-normal text-gray-400">관람객</span></div>
                </div>
                <div className="text-right space-y-1">
                  <div className="text-[10px] text-gray-500 font-bold uppercase tracking-widest">Artwork</div>
                  <div className="text-sm font-medium text-gray-400">{e.artworkTitle}</div>
                </div>
              </div>
            </div>
          </motion.div>
        ))}
        {entries.length === 0 && (
          <div className="col-span-full py-40 text-center bg-white/5 rounded-[40px] border border-dashed border-white/10">
            <Trophy className="w-20 h-20 text-gray-700 mx-auto mb-6 opacity-20" />
            <p className="text-gray-500 text-2xl font-light italic">
              아직 명예의 전당에 등록된 작품이 없습니다.<br />
              첫 번째 명예의 주인공이 되어보세요!
            </p>
          </div>
        )}
      </div>
    </motion.div>
  );
}
