import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Play, Pause, SkipForward, SkipBack, Volume2, VolumeX, Terminal, Skull } from 'lucide-react';

const GRID_SIZE = 25;
const CELL_SIZE = 15;

const TRACKS = [
  { id: '0x01', name: 'AI_GEN_SEQ_01.wav', url: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3' },
  { id: '0x02', name: 'AI_GEN_SEQ_02.wav', url: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-2.mp3' },
  { id: '0x03', name: 'AI_GEN_SEQ_03.wav', url: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-3.mp3' },
];

type Point = { x: number; y: number };
type Difficulty = 'EASY' | 'NORMAL' | 'HARD';
type Player = {
  id: number;
  body: Point[];
  dir: Point;
  color: string;
  score: number;
  isDead: boolean;
};
type Particle = {
  id: number;
  x: number;
  y: number;
  tx: number;
  ty: number;
  life: number;
  color: string;
};

type GameState = {
  players: Player[];
  food: Point;
  status: 'SETUP' | 'PLAYING' | 'GAME_OVER';
  particles: Particle[];
  shake: boolean;
};

const SPEED_MAP: Record<Difficulty, number> = {
  EASY: 150,
  NORMAL: 100,
  HARD: 60
};

export default function App() {
  // --- Audio State ---
  const [currentTrack, setCurrentTrack] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const audioRef = useRef<HTMLAudioElement>(null);

  // --- Setup State ---
  const [setup, setSetup] = useState<{ players: number; difficulty: Difficulty }>({
    players: 1,
    difficulty: 'NORMAL'
  });

  // --- High Score State ---
  const [highScores, setHighScores] = useState({
    single: 0,
    duo: { p1: 0, p2: 0 }
  });

  // --- Game State ---
  const [gameState, setGameState] = useState<GameState>({
    players: [],
    food: { x: 15, y: 15 },
    status: 'SETUP',
    particles: [],
    shake: false
  });

  const inputQueues = useRef<Record<number, Point[]>>({ 1: [], 2: [] });

  // --- Audio Logic ---
  useEffect(() => {
    if (audioRef.current) {
      if (isPlaying) {
        audioRef.current.play().catch(() => setIsPlaying(false));
      } else {
        audioRef.current.pause();
      }
    }
  }, [isPlaying, currentTrack]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.muted = isMuted;
    }
  }, [isMuted]);

  const togglePlay = () => setIsPlaying(!isPlaying);
  const nextTrack = () => setCurrentTrack((prev) => (prev + 1) % TRACKS.length);
  const prevTrack = () => setCurrentTrack((prev) => (prev - 1 + TRACKS.length) % TRACKS.length);
  const toggleMute = () => setIsMuted(!isMuted);

  // --- Input Handling ---
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) {
        e.preventDefault();
      }

      const pushInput = (playerId: number, dir: Point) => {
        const q = inputQueues.current[playerId];
        if (q && q.length < 3) q.push(dir);
      };

      switch (e.key) {
        case 'w': case 'W': pushInput(1, { x: 0, y: -1 }); break;
        case 's': case 'S': pushInput(1, { x: 0, y: 1 }); break;
        case 'a': case 'A': pushInput(1, { x: -1, y: 0 }); break;
        case 'd': case 'D': pushInput(1, { x: 1, y: 0 }); break;
        case 'ArrowUp': pushInput(2, { x: 0, y: -1 }); break;
        case 'ArrowDown': pushInput(2, { x: 0, y: 1 }); break;
        case 'ArrowLeft': pushInput(2, { x: -1, y: 0 }); break;
        case 'ArrowRight': pushInput(2, { x: 1, y: 0 }); break;
      }
    };
    window.addEventListener('keydown', handleKeyDown, { passive: false });
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // --- Game Loop ---
  useEffect(() => {
    if (gameState.status !== 'PLAYING') return;

    const baseSpeed = SPEED_MAP[setup.difficulty];
    const totalScore = gameState.players.reduce((acc, p) => acc + p.score, 0);
    const currentSpeed = Math.max(40, baseSpeed - Math.floor(totalScore / 50) * 5);

    const interval = setInterval(() => {
      setGameState(prev => {
        if (prev.status !== 'PLAYING') return prev;

        let foodEaten = false;
        let newShake = prev.shake;
        let newParticles = prev.particles.filter(p => p.life > Date.now());

        // 1. Move snakes
        let newPlayers = prev.players.map(p => {
          if (p.isDead) return p;

          let nextDir = p.dir;
          const q = inputQueues.current[p.id];
          while (q && q.length > 0) {
            const dir = q.shift()!;
            if ((p.dir.x !== 0 && dir.x !== -p.dir.x) || (p.dir.y !== 0 && dir.y !== -p.dir.y)) {
              nextDir = dir;
              break;
            }
          }

          const head = p.body[0];
          const newHead = { x: head.x + nextDir.x, y: head.y + nextDir.y };

          return {
            ...p,
            dir: nextDir,
            body: [newHead, ...p.body.slice(0, -1)]
          };
        });

        // 2. Check Collisions
        newPlayers = newPlayers.map(p => {
          if (p.isDead) return p;
          const head = p.body[0];

          // Wall
          if (head.x < 0 || head.x >= GRID_SIZE || head.y < 0 || head.y >= GRID_SIZE) {
            newShake = true;
            return { ...p, isDead: true };
          }

          // Other snakes & self
          let hit = false;
          for (const other of newPlayers) {
            for (let i = 0; i < other.body.length; i++) {
              if (other.id === p.id && i === 0) continue; // skip own head
              if (other.body[i].x === head.x && other.body[i].y === head.y) {
                hit = true;
                break;
              }
            }
          }
          if (hit) {
            newShake = true;
            return { ...p, isDead: true };
          }

          // Food
          if (head.x === prev.food.x && head.y === prev.food.y) {
            foodEaten = true;
            const tail = prev.players.find(op => op.id === p.id)!.body.slice(-1)[0];
            return { ...p, body: [...p.body, tail], score: p.score + 10 };
          }

          return p;
        });

        let newFood = prev.food;
        if (foodEaten) {
          const color = '#39ff14';
          const ptcls = Array.from({length: 15}).map((_, i) => ({
            id: Math.random(),
            x: prev.food.x,
            y: prev.food.y,
            tx: (Math.random() - 0.5) * 150,
            ty: (Math.random() - 0.2) * 150 + 50,
            life: Date.now() + 800,
            color
          }));
          newParticles = [...newParticles, ...ptcls];

          while (true) {
            newFood = {
              x: Math.floor(Math.random() * GRID_SIZE),
              y: Math.floor(Math.random() * GRID_SIZE)
            };
            const overlap = newPlayers.some(p => p.body.some(s => s.x === newFood.x && s.y === newFood.y));
            if (!overlap) break;
          }
        }

        let newStatus = prev.status;
        if (newPlayers.every(p => p.isDead)) {
          newStatus = 'GAME_OVER';
          setHighScores(hs => {
            if (setup.players === 1) {
              return { ...hs, single: Math.max(hs.single, newPlayers[0].score) };
            } else {
              return {
                ...hs,
                duo: {
                  p1: Math.max(hs.duo.p1, newPlayers[0].score),
                  p2: Math.max(hs.duo.p2, newPlayers[1].score)
                }
              };
            }
          });
        }

        return {
          ...prev,
          players: newPlayers,
          food: newFood,
          particles: newParticles,
          shake: newShake,
          status: newStatus
        };
      });
    }, currentSpeed);

    return () => clearInterval(interval);
  }, [gameState.status, setup.difficulty]);

  // --- Clear Shake ---
  useEffect(() => {
    if (gameState.shake) {
      const t = setTimeout(() => {
        setGameState(prev => ({ ...prev, shake: false }));
      }, 300);
      return () => clearTimeout(t);
    }
  }, [gameState.shake]);

  const startGame = () => {
    inputQueues.current = { 1: [], 2: [] };
    const initialPlayers: Player[] = [
      {
        id: 1,
        body: [{ x: 5, y: 12 }, { x: 5, y: 13 }, { x: 5, y: 14 }],
        dir: { x: 0, y: -1 },
        color: '#00ffff', // Cyan
        score: 0,
        isDead: false
      }
    ];

    if (setup.players === 2) {
      initialPlayers.push({
        id: 2,
        body: [{ x: GRID_SIZE - 6, y: 12 }, { x: GRID_SIZE - 6, y: 13 }, { x: GRID_SIZE - 6, y: 14 }],
        dir: { x: 0, y: -1 },
        color: '#ff00ff', // Magenta
        score: 0,
        isDead: false
      });
    }

    setGameState({
      players: initialPlayers,
      food: { x: Math.floor(GRID_SIZE / 2), y: Math.floor(GRID_SIZE / 2) },
      status: 'PLAYING',
      particles: [],
      shake: false
    });
  };

  return (
    <div className="min-h-screen w-full flex flex-col items-center justify-center p-4 relative font-mono text-cyan bg-[#050505] overflow-x-hidden overflow-y-auto screen-tear">
      <div className="scanlines"></div>
      <div className="crt-flicker fixed inset-0 bg-black/10 z-40 pointer-events-none"></div>
      <div className="static-noise"></div>

      <audio
        ref={audioRef}
        src={TRACKS[currentTrack].url}
        onEnded={nextTrack}
        loop={false}
      />

      {/* Header */}
      <header className="relative z-20 text-center mb-8 mt-8">
        <h1 className="text-3xl md:text-4xl font-display glitch-text text-cyan" data-text="NEON_SERPENT_OS">
          NEON_SERPENT_OS
        </h1>
        <p className="text-magenta mt-4 text-lg md:text-xl tracking-widest uppercase opacity-80 text-wave">
          SYS.VER: 9.9.9 // STATUS: ONLINE
        </p>
      </header>

      {/* Main Container */}
      <div className="flex flex-col gap-8 z-20 items-center justify-center w-full max-w-2xl pb-16">
        
        {/* Game Module */}
        <div className="border-glitch bg-[#0a0a0a]/90 p-6 flex flex-col gap-4 backdrop-blur-sm relative w-full">
          
          <div className="flex justify-between items-end border-b border-magenta/30 pb-2 mb-2 w-full">
             <div className="flex gap-8">
                {gameState.players.map(p => (
                   <div key={p.id} className="flex flex-col">
                      <span className="text-xs uppercase" style={{ color: p.color }}>ENT_0{p.id}_MEM</span>
                      <span className="text-2xl font-display" style={{ color: p.color }}>
                         {p.score.toString().padStart(4, '0')}
                      </span>
                   </div>
                ))}
             </div>
             <div className="text-xs text-cyan/50 uppercase text-right">
                GRID: {GRID_SIZE}x{GRID_SIZE}<br/>
                THREAT: {setup.difficulty}
             </div>
          </div>

          <div 
            className={`relative bg-[#050505] border border-cyan/40 overflow-hidden ${gameState.shake ? 'shake-screen' : ''}`}
            style={{ 
              width: `${GRID_SIZE * CELL_SIZE}px`, 
              height: `${GRID_SIZE * CELL_SIZE}px` 
            }}
          >
            {/* Grid Lines */}
            <div 
              className="absolute inset-0 opacity-20 pointer-events-none"
              style={{
                backgroundImage: `linear-gradient(#00ffff 1px, transparent 1px), linear-gradient(90deg, #00ffff 1px, transparent 1px)`,
                backgroundSize: `${CELL_SIZE}px ${CELL_SIZE}px`
              }}
            ></div>

            {gameState.status === 'SETUP' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/80 z-30 p-8">
                 <h2 className="text-xl font-display glitch-text text-magenta mb-8" data-text="INITIALIZE_SEQUENCE">INITIALIZE_SEQUENCE</h2>
                 
                 <div className="flex flex-col gap-6 w-full max-w-md">
                    <div className="flex flex-col gap-2">
                       <span className="text-cyan text-sm tracking-widest uppercase">&gt;&gt; SELECT_ENTITIES</span>
                       <div className="flex gap-4">
                          <button 
                             onClick={() => setSetup(s => ({...s, players: 1}))}
                             className={`flex-1 py-3 font-display text-xs border cursor-pointer ${setup.players === 1 ? 'bg-cyan text-black border-cyan' : 'bg-transparent text-cyan border-cyan/50 hover:bg-cyan/20'}`}
                          >
                             1_PLAYER
                          </button>
                          <button 
                             onClick={() => setSetup(s => ({...s, players: 2}))}
                             className={`flex-1 py-3 font-display text-xs border cursor-pointer ${setup.players === 2 ? 'bg-magenta text-black border-magenta' : 'bg-transparent text-magenta border-magenta/50 hover:bg-magenta/20'}`}
                          >
                             2_PLAYERS
                          </button>
                       </div>
                    </div>

                    <div className="flex flex-col gap-2">
                       <span className="text-cyan text-sm tracking-widest uppercase">&gt;&gt; THREAT_LEVEL</span>
                       <div className="flex gap-2">
                          {(['EASY', 'NORMAL', 'HARD'] as Difficulty[]).map(diff => (
                             <button 
                                key={diff}
                                onClick={() => setSetup(s => ({...s, difficulty: diff}))}
                                className={`flex-1 py-2 font-mono text-lg border cursor-pointer ${setup.difficulty === diff ? 'bg-neon-green text-black border-neon-green' : 'bg-transparent text-neon-green border-neon-green/50 hover:bg-neon-green/20'}`}
                             >
                                {diff}
                             </button>
                          ))}
                       </div>
                    </div>

                    <button 
                       onClick={startGame}
                       className="mt-8 py-4 bg-black border-2 border-cyan text-cyan font-display text-lg hover:bg-cyan hover:text-black transition-colors glitch-text cursor-pointer"
                       data-text="EXECUTE"
                    >
                       EXECUTE
                    </button>
                 </div>
              </div>
            )}

            {gameState.status === 'GAME_OVER' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/90 z-30 gap-6 border-glitch">
                 <Skull className="w-16 h-16 text-magenta animate-bounce" />
                 <h2 className="text-2xl font-display glitch-text text-magenta" data-text="CRITICAL_FAILURE">
                    CRITICAL_FAILURE
                 </h2>
                 <div className="flex flex-col gap-2 text-center">
                    {gameState.players.map(p => (
                       <div key={p.id} className="text-lg font-mono" style={{ color: p.color }}>
                          ENTITY_0{p.id} SCORE: {p.score} {p.isDead ? '[TERMINATED]' : '[SURVIVED]'}
                       </div>
                    ))}
                 </div>
                 <button 
                    onClick={() => setGameState(s => ({...s, status: 'SETUP'}))}
                    className="mt-4 px-6 py-3 border border-cyan text-cyan font-display hover:bg-cyan hover:text-black transition-colors cursor-pointer"
                 >
                    REBOOT_SYSTEM
                 </button>
              </div>
            )}

            {/* Particles */}
            {gameState.particles.map(p => (
               <div 
                  key={p.id}
                  className="particle absolute w-2 h-2 rounded-full z-10"
                  style={{
                     left: `${p.x * CELL_SIZE + (CELL_SIZE / 2)}px`,
                     top: `${p.y * CELL_SIZE + (CELL_SIZE / 2)}px`,
                     backgroundColor: p.color,
                     boxShadow: `0 0 10px ${p.color}, 0 0 20px ${p.color}`,
                     '--tx': `${p.tx}px`,
                     '--ty': `${p.ty}px`
                  } as React.CSSProperties}
               />
            ))}

            {/* Food */}
            {gameState.status === 'PLAYING' && (
              <div
                className="absolute animate-pulse z-10"
                style={{
                  left: `${gameState.food.x * CELL_SIZE}px`,
                  top: `${gameState.food.y * CELL_SIZE}px`,
                  width: `${CELL_SIZE}px`,
                  height: `${CELL_SIZE}px`,
                  backgroundColor: '#39ff14',
                  boxShadow: '0 0 15px #39ff14, 0 0 30px #39ff14',
                  borderRadius: '50%'
                }}
              />
            )}

            {/* Snakes */}
            {gameState.status !== 'SETUP' && gameState.players.map(p => p.body.map((segment, index) => (
              <div
                key={`${p.id}-${index}`}
                className="absolute z-20"
                style={{
                  left: `${segment.x * CELL_SIZE}px`,
                  top: `${segment.y * CELL_SIZE}px`,
                  width: `${CELL_SIZE}px`,
                  height: `${CELL_SIZE}px`,
                  backgroundColor: p.color,
                  boxShadow: index === 0 ? `0 0 15px ${p.color}, 0 0 30px ${p.color}` : `0 0 8px ${p.color}`,
                  border: '1px solid #000',
                  opacity: p.isDead ? 0.5 : 1
                }}
              />
            )))}
          </div>
          
          <div className="text-xs text-center text-cyan/50 mt-2">
            {setup.players === 1 ? 'USE [W][A][S][D] TO NAVIGATE' : 'ENT_01: [W][A][S][D] // ENT_02: [ARROWS]'}
          </div>
        </div>

        {/* Score History Module */}
        <div className="border-glitch bg-[#0a0a0a]/90 p-6 flex flex-col gap-4 backdrop-blur-sm w-full">
          <div className="flex items-center gap-2 border-b border-cyan/30 pb-2">
            <Terminal className="text-cyan w-5 h-5" />
            <h2 className="text-xl font-display text-cyan text-wave">SYS_RECORDS</h2>
          </div>
          <div className="flex justify-between font-mono text-lg text-wave">
            <div className="flex flex-col gap-2">
              <span className="text-magenta uppercase tracking-widest">Single_Player</span>
              <span className="text-cyan">HIGH_SCORE: {highScores.single.toString().padStart(4, '0')}</span>
            </div>
            <div className="flex flex-col gap-2 text-right">
              <span className="text-magenta uppercase tracking-widest">Duo_Player</span>
              <span className="text-cyan">ENT_01 HIGH: {highScores.duo.p1.toString().padStart(4, '0')}</span>
              <span className="text-cyan">ENT_02 HIGH: {highScores.duo.p2.toString().padStart(4, '0')}</span>
            </div>
          </div>
        </div>

        {/* Audio Player Module */}
        <div className="border-glitch bg-[#0a0a0a]/90 p-6 w-full flex flex-col gap-6 backdrop-blur-sm">
          <div className="flex items-center gap-2 border-b border-cyan/30 pb-2">
            <Terminal className="text-cyan w-5 h-5" />
            <h2 className="text-xl font-display text-cyan text-wave">AUDIO_CORE</h2>
          </div>
          
          <div className="flex flex-col gap-2 text-wave">
            <div className="text-sm text-cyan/70 uppercase tracking-widest">NOW_PLAYING:</div>
            <div className="text-lg text-magenta glitch-text truncate" data-text={TRACKS[currentTrack].name}>
              {TRACKS[currentTrack].name}
            </div>
            <div className="text-xs text-cyan/50 mt-1">
              [ {currentTrack + 1} / {TRACKS.length} ]
            </div>
          </div>

          <div className="flex justify-between items-center mt-4 border border-magenta/30 p-2">
            <button onClick={prevTrack} className="btn-glitch p-2 text-cyan hover:text-black cursor-pointer">
              <SkipBack className="w-6 h-6" />
            </button>
            <button onClick={togglePlay} className="btn-glitch p-3 border border-cyan text-cyan hover:text-black cursor-pointer">
              {isPlaying ? <Pause className="w-8 h-8" /> : <Play className="w-8 h-8 ml-1" />}
            </button>
            <button onClick={nextTrack} className="btn-glitch p-2 text-cyan hover:text-black cursor-pointer">
              <SkipForward className="w-6 h-6" />
            </button>
          </div>

          <div className="flex items-center justify-between mt-2">
            <div className="text-xs text-cyan/70">VOL_CTRL</div>
            <button onClick={toggleMute} className="btn-glitch p-1 text-magenta hover:text-black cursor-pointer">
              {isMuted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
            </button>
          </div>

          {/* Audio Visualizer Fake */}
          <div className="h-12 flex items-end gap-1 mt-4 opacity-70">
            {[...Array(32)].map((_, i) => (
              <div 
                key={i} 
                className="w-full bg-cyan transition-all duration-100"
                style={{ 
                  height: isPlaying ? `${Math.max(10, Math.random() * 100)}%` : '5%',
                  animationDelay: `${i * 0.05}s`
                }}
              ></div>
            ))}
          </div>
        </div>

      </div>
    </div>
  );
}
