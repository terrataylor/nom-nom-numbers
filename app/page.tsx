import React, { useState, useEffect, useRef, useCallback } from 'react';
import { initializeApp } from "firebase/app";
import { 
  getAuth, 
  signInAnonymously, 
  signInWithCustomToken, 
  onAuthStateChanged 
} from "firebase/auth";
import { 
  getFirestore, 
  collection, 
  addDoc, 
  onSnapshot, 
  setLogLevel 
} from "firebase/firestore";

// --- Firebase Configuration ---
// These global variables are provided by the environment.
const firebaseConfig = JSON.parse(
  typeof __firebase_config !== 'undefined' 
    ? __firebase_config 
    : '{}'
);
const appId = typeof __app_id !== 'undefined' ? __app_id : 'default-word-kitten-v2';

// --- Game Data ---
const ALL_WORDS = [
  { word: 'RUN', type: 'verb', vowel: 'u' },
  { word: 'CAT', type: 'noun', vowel: 'a' },
  { word: 'SIT', type: 'verb', vowel: 'i' },
  { word: 'DOG', type: 'noun', vowel: 'o' },
  { word: 'JUMP', type: 'verb', vowel: 'u' },
  { word: 'BOX', type: 'noun', vowel: 'o' },
  { word: 'READ', type: 'verb', vowel: 'e' },
  { word: 'BOOK', type: 'noun', vowel: 'o' },
  { word: 'EAT', type: 'verb', vowel: 'e' },
  { word: 'FISH', type: 'noun', vowel: 'i' },
  { word: 'PLAY', type: 'verb', vowel: 'a' },
  { word: 'TREE', type: 'noun', vowel: 'e' },
  { word: 'TALK', type: 'verb', vowel: 'a' },
  { word: 'WALK', type: 'verb', vowel: 'a' },
  { word: 'BED', type: 'noun', vowel: 'e' },
  { word: 'SLEEP', type: 'verb', vowel: 'e' },
  { word: 'CAR', type: 'noun', vowel: 'a' },
  { word: 'FLY', type: 'verb', vowel: 'y' },
  { word: 'SKY', type: 'noun', vowel: 'y' },
  { word: 'DRINK', type: 'verb', vowel: 'i' },
];

const OBJECTIVES = [
  { text: 'Eat all VERBS', filter: w => w.type === 'verb' },
  { text: 'Eat all NOUNS', filter: w => w.type === 'noun' },
  { text: 'Eat words with vowel "a"', filter: w => w.vowel === 'a' },
  { text: 'Eat words with vowel "e"', filter: w => w.vowel === 'e' },
  { text: 'Eat words with vowel "i"', filter: w => w.vowel === 'i' },
  { text: 'Eat words with vowel "o"', filter: w => w.vowel === 'o' },
  { text: 'Eat words with vowel "u"', filter: w => w.vowel === 'u' },
];

const CUTSCENES = [
  "The kitten distracts the teacher with a laser pointer! Success!",
  "Meow! You found all the words. The teacher is busy grading papers.",
  "Purrfect! The kitten bats a ball of yarn while the teacher isn't looking.",
  "Level clear! The kitten takes a quick cat-nap before the next challenge.",
];

// --- Game Board Configuration ---
const GRID_SIZE = 14;
const CELL_SIZE_PX = 40;
const GAME_SPEED_START = 500;
const GAME_SPEED_INCREMENT = 50;

// --- Helper Functions ---
const getRandomPosition = (existingPositions = []) => {
  let pos;
  do {
    pos = {
      x: Math.floor(Math.random() * GRID_SIZE),
      y: Math.floor(Math.random() * GRID_SIZE),
    };
  } while (
    existingPositions.some(p => p.x === pos.x && p.y === pos.y)
  );
  return pos;
};

// Custom useInterval hook
function useInterval(callback, delay) {
  const savedCallback = useRef();

  useEffect(() => {
    savedCallback.current = callback;
  }, [callback]);

  useEffect(() => {
    function tick() {
      savedCallback.current();
    }
    if (delay !== null) {
      let id = setInterval(tick, delay);
      return () => clearInterval(id);
    }
  }, [delay]);
}

// --- SVG Sprites ---
const KittenSprite = ({ hit, isEating }) => (
  <svg 
    viewBox="0 0 100 100" 
    className={`w-full h-full ${hit ? 'animate-pulse' : ''} ${isEating ? 'animate-eating-kitten' : ''}`}
  >
    {/* Calico Patches */}
    <path d="M 20 50 A 10 10 0 0 1 40 50" fill="#E08C3C" />
    <path d="M 60 40 A 15 15 0 0 1 80 50" fill="#2E2E2E" />
    <path d="M 40 70 A 10 10 0 0 1 55 80" fill="#E08C3C" />
    
    {/* Body */}
    <path d="M 50 20 A 30 40 0 0 1 50 90 A 30 40 0 0 1 50 20" fill="#FFFFFF" stroke="#1c1c1c" strokeWidth="2"/>
    
    {/* Head */}
    <circle cx="50" cy="45" r="25" fill="#FFFFFF" stroke="#1c1c1c" strokeWidth="2"/>
    
    {/* Ears */}
    <path d="M 30 20 L 25 35 L 40 30 Z" fill="#E08C3C" stroke="#1c1c1c" strokeWidth="2"/>
    <path d="M 70 20 L 75 35 L 60 30 Z" fill="#2E2E2E" stroke="#1c1c1c" strokeWidth="2"/>
    
    {/* Eyes */}
    <circle cx="40" cy="45" r="3" fill={hit ? "red" : "black"} />
    <circle cx="60" cy="45" r="3" fill={hit ? "red" : "black"} />
    
    {/* Nose/Mouth */}
    <path d="M 48 52 L 52 52 L 50 55 Z" fill="#FFB6C1" />
    <path d={`M 50 55 ${isEating ? 'Q 50 65 50 58' : 'Q 45 60 40 58'}`} stroke="black" fill="none" strokeWidth="1" />
    <path d={`M 50 55 ${isEating ? 'Q 50 65 50 58' : 'Q 55 60 60 58'}`} stroke="black" fill="none" strokeWidth="1" />
  </svg>
);

const TeacherSprite = ({ hitting }) => (
  <svg viewBox="0 0 100 100" className="w-full h-full">
    {/* Head */}
    <circle cx="50" cy="30" r="20" fill="#F0D9B5" stroke="#1c1c1c" strokeWidth="2"/>
    
    {/* Glasses */}
    <circle cx="40" cy="30" r="5" fill="none" stroke="black" strokeWidth="2"/>
    <circle cx="60" cy="30" r="5" fill="none" stroke="black" strokeWidth="2"/>
    <line x1="45" y1="30" x2="55" y2="30" stroke="black" strokeWidth="2"/>
    
    {/* Eyes (angry) */}
    <line x1="38" y1="28" x2="42" y2="30" stroke="black" strokeWidth="2"/>
    <line x1="58" y1="30" x2="62" y2="28" stroke="black" strokeWidth="2"/>
    
    {/* Mouth (frown) */}
    <path d="M 45 40 Q 50 35 55 40" stroke="black" fill="none" strokeWidth="2" />

    {/* Body */}
    <path d="M 30 50 L 30 90 L 70 90 L 70 50 Z" fill="#4A90E2" stroke="#1c1c1c" strokeWidth="2"/>
    
    {/* Ruler */}
    <rect 
      x={hitting ? "5" : "65"} 
      y={hitting ? "50" : "50"} 
      width="10" 
      height="40" 
      fill="#D2B48C" 
      stroke="black" 
      strokeWidth="1"
      transform={hitting ? "rotate(-45 50 70)" : "rotate(10 70 50)"}
      className="transition-transform duration-100"
    />
  </svg>
);

const WordCell = ({ word, isEaten }) => (
  <div className={`flex items-center justify-center w-full h-full text-xs font-bold text-gray-700 bg-yellow-100 border border-yellow-300 rounded transition-all duration-200 ${isEaten ? 'scale-0 opacity-0' : 'scale-100 opacity-100'}`}>
    {word.word}
  </div>
);

// --- Main App Component ---
export default function Home() {
  const [view, setView] = useState('menu'); // 'menu', 'game', 'hall_of_fame'
  const [db, setDb] = useState(null);
  const [auth, setAuth] = useState(null);
  const [userId, setUserId] = useState(null);
  const [highScores, setHighScores] = useState([]);
  const [playerName, setPlayerName] = useState('Kitten');

  const [level, setLevel] = useState(1);
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(3);
  const [playerPos, setPlayerPos] = useState({ x: 7, y: 7 });
  const [teachers, setTeachers] = useState([]); // [{id, x, y, hitting}]
  const [words, setWords] = useState([]); // [{id, word, type, vowel, x, y, isEaten: bool}]
  const [currentObjective, setCurrentObjective] = useState(OBJECTIVES[0]);
  const [targetWordCount, setTargetWordCount] = useState(0);

  const [gameSpeed, setGameSpeed] = useState(GAME_SPEED_START);
  const [isRunning, setIsRunning] = useState(false);
  const [gameOver, setGameOver] = useState(false);
  const [gameMessage, setGameMessage] = useState(''); // For cutscenes, hit messages
  const [playerHit, setPlayerHit] = useState(false);
  const [kittenEating, setKittenEating] = useState(false);
  
  const hofCollectionRef = useRef(null);

  // --- Firebase Initialization ---
  useEffect(() => {
    try {
      const app = initializeApp(firebaseConfig);
      const authInstance = getAuth(app);
      const dbInstance = getFirestore(app);
      setLogLevel('Debug');
      
      setDb(dbInstance);
      setAuth(authInstance);

      onAuthStateChanged(authInstance, (user) => {
        if (user) {
          setUserId(user.uid);
        } else {
          const token = typeof __initial_auth_token !== 'undefined' ? __initial_auth_token : null;
          if (token) {
            signInWithCustomToken(authInstance, token)
              .then((userCredential) => setUserId(userCredential.user.uid))
              .catch((error) => {
                console.error("Custom token sign-in failed:", error);
                signInAnonymously(authInstance)
                  .then((userCredential) => setUserId(userCredential.user.uid))
                  .catch((anonError) => console.error("Anonymous sign-in failed:", anonError));
              });
          } else {
            signInAnonymously(authInstance)
              .then((userCredential) => setUserId(userCredential.user.uid))
              .catch((anonError) => console.error("Anonymous sign-in failed:", anonError));
          }
        }
      });
    } catch (e) {
      console.error("Firebase init error:", e);
    }
  }, []);

  // --- High Score Management ---
  useEffect(() => {
    if (db && userId) {
      hofCollectionRef.current = collection(db, 'artifacts', appId, 'public', 'data', 'word-kitten-hof');
      
      const unsubscribe = onSnapshot(hofCollectionRef.current, (snapshot) => {
        const scores = [];
        snapshot.forEach(doc => scores.push({ id: doc.id, ...doc.data() }));
        
        // Sort in JS (descending) as required
        const sortedScores = scores
          .sort((a, b) => b.score - a.score)
          .slice(0, 10);
          
        setHighScores(sortedScores);
      }, (error) => {
        console.error("Error fetching high scores:", error);
      });

      return () => unsubscribe();
    }
  }, [db, userId]);

  const submitHighScore = async () => {
    if (playerName.trim() === '') {
      alert("Please enter a name!"); // Using simple modal
      return;
    }
    if (hofCollectionRef.current) {
      try {
        await addDoc(hofCollectionRef.current, {
          name: playerName,
          score: score,
          level: level,
        });
        setGameOver(false);
        setView('hall_of_fame');
      } catch (error) {
        console.error("Error adding high score:", error);
        setGameMessage("Error saving score. Please try again.");
      }
    }
  };

  // --- Game Setup ---
  const setupLevel = (newLevel) => {
    setLevel(newLevel);
    setGameSpeed(Math.max(150, GAME_SPEED_START - (newLevel - 1) * GAME_SPEED_INCREMENT));
    
    const newObjective = OBJECTIVES[(newLevel - 1) % OBJECTIVES.length];
    setCurrentObjective(newObjective);

    const newPlayerPos = { x: Math.floor(GRID_SIZE / 2), y: Math.floor(GRID_SIZE / 2) };
    setPlayerPos(newPlayerPos);

    let occupiedPositions = [newPlayerPos];
    
    // Setup Teachers
    const numTeachers = Math.min(5, 1 + Math.floor(newLevel / 2));
    const newTeachers = [];
    for (let i = 0; i < numTeachers; i++) {
      const pos = getRandomPosition(occupiedPositions);
      newTeachers.push({ id: i, ...pos, hitting: false });
      occupiedPositions.push(pos);
    }
    setTeachers(newTeachers);

    // Setup Words
    const numWords = Math.min(ALL_WORDS.length, 10 + newLevel);
    let newWords = [];
    let targetCount = 0;
    
    // Ensure at least a few target words
    const targetWords = ALL_WORDS.filter(newObjective.filter);
    const nonTargetWords = ALL_WORDS.filter(w => !newObjective.filter(w));
    
    const numTargets = Math.min(targetWords.length, 3 + newLevel);
    const numNonTargets = numWords - numTargets;

    for (let i = 0; i < numTargets; i++) {
        const word = targetWords[i % targetWords.length];
        const pos = getRandomPosition(occupiedPositions);
        newWords.push({ ...word, id: `w${i}`, ...pos, isEaten: false });
        occupiedPositions.push(pos);
        targetCount++;
    }
    
    for (let i = 0; i < numNonTargets; i++) {
        const word = nonTargetWords[i % nonTargetWords.length];
        const pos = getRandomPosition(occupiedPositions);
        newWords.push({ ...word, id: `w${i + numTargets}`, ...pos, isEaten: false });
        occupiedPositions.push(pos);
    }
    
    setWords(newWords);
    setTargetWordCount(targetCount);
    setGameOver(false);
    setIsRunning(true);
  };

  const startGame = () => {
    setScore(0);
    setLives(3);
    setupLevel(1);
    setView('game');
  };

  const returnToMenu = () => {
    setIsRunning(false);
    setGameOver(false);
    setView('menu');
  };

  // --- Game Logic ---

  // Player Movement
  const handleKeyDown = useCallback((e) => {
    if (!isRunning || gameOver || gameMessage) return;

    setPlayerPos(prevPos => {
      let newPos = { ...prevPos };
      if (e.key === 'ArrowUp') newPos.y = Math.max(0, prevPos.y - 1);
      else if (e.key === 'ArrowDown') newPos.y = Math.min(GRID_SIZE - 1, prevPos.y + 1);
      else if (e.key === 'ArrowLeft') newPos.x = Math.max(0, prevPos.x - 1);
      else if (e.key === 'ArrowRight') newPos.x = Math.min(GRID_SIZE - 1, prevPos.x + 1);
      
      // Don't update if no move
      if (newPos.x === prevPos.x && newPos.y === prevPos.y) {
        return prevPos;
      }
      
      // Check collisions after move
      checkCollisions(newPos);
      return newPos;
    });
  }, [isRunning, gameOver, gameMessage, words, teachers, currentObjective, lives, score, targetWordCount]); // Dependencies

  // Check all collisions
  const checkCollisions = (pos) => {
    // 1. Word Collision
    const wordIndex = words.findIndex(w => w.x === pos.x && w.y === pos.y && !w.isEaten);
    if (wordIndex > -1) {
      const eatenWord = words[wordIndex];
      if (currentObjective.filter(eatenWord)) {
        // Correct word
        setScore(s => s + 10 * level);
        setWords(w => w.map((word, i) => i === wordIndex ? { ...word, isEaten: true } : word)); // Mark as eaten
        setTargetWordCount(t => {
          const newT = t - 1;
          if (newT === 0) {
            // Level Complete
            setIsRunning(false);
            setGameMessage(CUTSCENES[Math.floor(Math.random() * CUTSCENES.length)]);
          }
          return newT;
        });
        setKittenEating(true); // Trigger eating animation
        setTimeout(() => setKittenEating(false), 200); // Reset after animation
      } else {
        // Wrong word
        triggerHit("Wrong word! That's a noun, not a verb!");
      }
    }

    // 2. Teacher Collision
    if (teachers.some(t => t.x === pos.x && t.y === pos.y)) {
      triggerHit("Ouch! Caught by the teacher!");
      // Teacher will also be "hitting"
      setTeachers(prev => prev.map(t => 
        (t.x === pos.x && t.y === pos.y) ? { ...t, hitting: true } : t
      ));
    }
  };

  // Teacher Movement (Game Loop)
  const moveTeachers = () => {
    setTeachers(prevTeachers => 
      prevTeachers.map(teacher => {
        if (teacher.hitting) return { ...teacher, hitting: false }; // Reset hitting state
        
        const dx = playerPos.x - teacher.x;
        const dy = playerPos.y - teacher.y;
        let newPos = { ...teacher };

        // Simple chase logic
        if (Math.abs(dx) > Math.abs(dy)) {
          // Move horizontally
          newPos.x += Math.sign(dx);
        } else {
          // Move vertically
          newPos.y += Math.sign(dy);
        }
        
        // Prevent teachers from occupying the same spot
        const isOccupied = prevTeachers.some(t => 
            t.id !== teacher.id && t.x === newPos.x && t.y === newPos.y
        );

        if (isOccupied) return teacher; // Stay put if blocked

        // Check for collision *with player* after teacher move
        if (newPos.x === playerPos.x && newPos.y === playerPos.y) {
          triggerHit("The teacher caught you!");
          newPos.hitting = true;
        }
        
        return newPos;
      })
    );
  };
  
  // Handle player getting hit
  const triggerHit = (message) => {
    setIsRunning(false);
    setPlayerHit(true);
    setLives(l => {
      const newLives = l - 1;
      if (newLives <= 0) {
        setGameMessage("Game Over!");
        setGameOver(true);
        setIsRunning(false);
      } else {
        setGameMessage(message);
      }
      return newLives;
    });
  };
  
  const closeMessageModal = () => {
    setGameMessage('');
    setPlayerHit(false);
    
    if (gameOver) {
      // Stay on game over screen
    } else if (targetWordCount === 0) {
      // Level up
      setupLevel(level + 1);
    } else {
      // Just got hit, continue level
      setPlayerPos({ x: Math.floor(GRID_SIZE / 2), y: Math.floor(GRID_SIZE / 2) });
      setIsRunning(true);
    }
  };

  // Attach key listener
  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [handleKeyDown]); // Re-attach if handleKeyDown changes

  // Start game loop
  useInterval(() => {
    moveTeachers();
  }, isRunning ? gameSpeed : null);


  // --- Render Functions ---
  
  const renderGrid = () => {
    const cells = [];
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        let content = null;
        const key = `${x}-${y}`;
        
        // Find entity at this position
        if (playerPos.x === x && playerPos.y === y) {
          content = <KittenSprite hit={playerHit} isEating={kittenEating} />;
        } else {
          const teacher = teachers.find(t => t.x === x && t.y === y);
          if (teacher) {
            content = <TeacherSprite hitting={teacher.hitting} />;
          } else {
            const word = words.find(w => w.x === x && w.y === y);
            if (word) {
              content = <WordCell word={word} isEaten={word.isEaten} />;
            }
          }
        }
        
        cells.push(
          <div 
            key={key} 
            className="w-10 h-10 border border-gray-200 bg-gray-50 relative overflow-hidden" // Added overflow-hidden for transition
            style={{ width: CELL_SIZE_PX, height: CELL_SIZE_PX }}
          >
            {content}
          </div>
        );
      }
    }
    return cells;
  };
  
  const renderModal = () => (
    <div className="absolute inset-0 z-10 flex items-center justify-center bg-black bg-opacity-75">
      <div className="p-8 bg-white rounded-lg shadow-xl text-center">
        <h2 className="text-2xl font-bold mb-4">{gameMessage}</h2>
        {gameOver ? (
          <div className="flex flex-col space-y-4">
            <p className="text-lg">Your final score: <span className="font-bold">{score}</span></p>
            <input
              type="text"
              placeholder="Enter your name"
              value={playerName}
              onChange={(e) => setPlayerName(e.target.value)}
              className="px-4 py-2 border rounded-md"
            />
            <button
              onClick={submitHighScore}
              className="px-6 py-2 bg-green-500 text-white font-bold rounded-md hover:bg-green-600 transition-colors"
            >
              Submit to Hall of Fame
            </button>
            <button
              onClick={returnToMenu}
              className="px-6 py-2 bg-gray-500 text-white font-bold rounded-md hover:bg-gray-600 transition-colors"
            >
              Back to Menu
            </button>
          </div>
        ) : (
          <button
            onClick={closeMessageModal}
            className="px-6 py-2 bg-blue-500 text-white font-bold rounded-md hover:bg-blue-600 transition-colors"
          >
            {targetWordCount === 0 ? "Next Level" : "Continue"}
          </button>
        )}
      </div>
    </div>
  );

  const renderMenu = () => (
    <div className="flex flex-col items-center justify-center h-full space-y-6 bg-blue-50">
      <h1 className="text-5xl font-bold text-blue-800" style={{fontFamily: "'Comic Sans MS', cursive"}}>Kitten Word Chomper</h1>
      <p className="text-lg text-gray-700">Your User ID: {userId ? userId : "Connecting..."}</p>
      <button
        onClick={startGame}
        className="px-10 py-4 text-2xl font-bold text-white bg-green-500 rounded-lg shadow-md hover:bg-green-600 transition-transform transform hover:scale-105"
      >
        Start Game
      </button>
      <button
        onClick={() => setView('hall_of_fame')}
        className="px-10 py-4 text-2xl font-bold text-white bg-yellow-500 rounded-lg shadow-md hover:bg-yellow-600 transition-transform transform hover:scale-105"
      >
        Kitten Hall of Fame
      </button>
    </div>
  );

  const renderHallOfFame = () => (
    <div className="flex flex-col items-center h-full p-8 bg-yellow-50">
      <h1 className="text-4xl font-bold text-yellow-800 mb-6" style={{fontFamily: "'Comic Sans MS', cursive"}}>Kitten Hall of Fame</h1>
      <div className="w-full max-w-md bg-white rounded-lg shadow-xl p-6">
        {highScores.length === 0 ? (
          <p className="text-center text-gray-600">No scores yet. Be the first!</p>
        ) : (
          <ol className="list-decimal list-inside space-y-3">
            {highScores.map(entry => (
              <li key={entry.id} className="text-lg text-gray-800">
                <span className="font-bold text-red-600">{entry.name}</span> - {entry.score} (Lvl {entry.level})
              </li>
            ))}
          </ol>
        )}
      </div>
      <button
        onClick={returnToMenu}
        className="mt-8 px-8 py-3 text-xl font-bold text-white bg-gray-500 rounded-lg shadow-md hover:bg-gray-600 transition-colors"
      >
        Back to Menu
      </button>
    </div>
  );

  const renderGame = () => (
    <div className="flex flex-col items-center justify-center h-full bg-green-100 p-4">
      {/* Game Message / Cutscene / Game Over Modal */}
      {(gameMessage || gameOver) && renderModal()}

      {/* Header */}
      <div className="w-full max-w-lg mb-2 p-3 bg-white rounded-lg shadow-md flex justify-between items-center">
        <div className="text-lg">
          <strong>Score:</strong> {score}
        </div>
        <div className="text-lg text-red-600">
          <strong>Lives:</strong> {'❤️'.repeat(lives)}
        </div>
        <div className="text-lg">
          <strong>Level:</strong> {level}
        </div>
      </div>
      
      {/* Objective */}
      <div className="w-full max-w-lg mb-2 p-3 bg-blue-100 border-blue-300 border-2 rounded-lg shadow-md text-center">
        <h2 className="text-xl font-bold text-blue-800">{currentObjective.text}</h2>
      </div>

      {/* Game Board */}
      <div
        className="bg-white shadow-inner border-4 border-gray-400"
        style={{
          display: 'grid',
          gridTemplateColumns: `repeat(${GRID_SIZE}, ${CELL_SIZE_PX}px)`,
          gridTemplateRows: `repeat(${GRID_SIZE}, ${CELL_SIZE_PX}px)`,
          width: GRID_SIZE * CELL_SIZE_PX,
          height: GRID_SIZE * CELL_SIZE_PX,
        }}
      >
        {renderGrid()}
      </div>
    </div>
  );

  return (
    <div className="w-full h-screen font-sans" style={{fontFamily: "'Comic Sans MS', cursive"}}>
      <style>
        {`
          @keyframes eating-kitten {
            0% { transform: scale(1); }
            50% { transform: scale(1.1); }
            100% { transform: scale(1); }
          }
          .animate-eating-kitten {
            animation: eating-kitten 0.2s ease-in-out;
          }
        `}
      </style>
      {view === 'menu' && renderMenu()}
      {view === 'game' && renderGame()}
      {view === 'hall_of_fame' && renderHallOfFame()}
    </div>
  );
}


