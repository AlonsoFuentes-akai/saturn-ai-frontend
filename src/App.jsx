import React, { useState, useEffect, useRef } from 'react';

// Firebase imports
import { initializeApp } from "firebase/app";
import {
    getAuth,
    onAuthStateChanged,
    signOut,
    sendPasswordResetEmail,
    createUserWithEmailAndPassword,
    signInWithEmailAndPassword
} from "firebase/auth";
import { getFirestore, collection, addDoc, query, where, onSnapshot, doc, deleteDoc, serverTimestamp, orderBy } from "firebase/firestore";
import { getStorage, ref, uploadBytesResumable, getDownloadURL, deleteObject } from "firebase/storage";

// --- START OF FIREBASE CONFIG ---
// Make sure your environment variables (.env.local) are set up
const firebaseConfig = {
    apiKey: process.env.REACT_APP_FIREBASE_API_KEY,
    authDomain: process.env.REACT_APP_FIREBASE_AUTH_DOMAIN,
    projectId: process.env.REACT_APP_FIREBASE_PROJECT_ID,
    storageBucket: process.env.REACT_APP_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: process.env.REACT_APP_FIREBASE_MESSAGING_SENDER_ID,
    appId: process.env.REACT_APP_FIREBASE_APP_ID
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const storage = getStorage(app);
// --- END OF FIREBASE CONFIG ---

// --- SVG Icons ---
const DashboardIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h7" /></svg>;
const ChatIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" /></svg>;
const UploadIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6 mr-2" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" /></svg>;
const DeleteIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>;
const FilePdfIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6 text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>;
const SendIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" /></svg>;
const LogoutIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H7a3 3 0 01-3-3v-10a3 3 0 013-3h3a3 3 0 013 3v1" /></svg>;
const ArrowLeftIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>;

// --- RAG ChatBot Component ---
function ChatBot({ user, onBack }) {
    const [messages, setMessages] = useState([
        {
            id: 1,
            text: "Bienvenido. Soy tu asistente legal virtual. Mis respuestas se basan estrictamente en el Código del Trabajo de Honduras.\n\n**¿En qué puedo ayudarte hoy?**",
            isBot: true,
            timestamp: new Date()
        }
    ]);
    const [inputMessage, setInputMessage] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [ragStatus, setRagStatus] = useState('loading'); // loading, ready, error
    const messagesEndRef = useRef(null);
    const chatContainerRef = useRef(null);

    const API_BASE_URL = process.env.REACT_APP_RAG_API_URL || 'http://localhost:8000';

    useEffect(() => {
        scrollToBottom();
    }, [messages]);

    useEffect(() => {
        checkRagStatus();
    }, []);

    const scrollToBottom = () => {
        messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    };

    const checkRagStatus = async () => {
        try {
            const response = await fetch(`${API_BASE_URL}/status`);
            if (response.ok) {
                const data = await response.json();
                setRagStatus(data.status);
            } else {
                setRagStatus('error');
            }
        } catch (error) {
            console.error('Error checking RAG status:', error);
            setRagStatus('error');
        }
    };

    const sendMessage = async () => {
        if (!inputMessage.trim() || isLoading || ragStatus !== 'ready') return;

        const userMessage = {
            id: Date.now(),
            text: inputMessage.trim(),
            isBot: false,
            timestamp: new Date()
        };

        // Prepare history in the format the API expects
        const historyForAPI = messages.map(msg => ({
            role: msg.isBot ? 'assistant' : 'user',
            content: msg.text
        }));

        setMessages(prev => [...prev, userMessage]);
        setInputMessage('');
        setIsLoading(true);

        try {
            const response = await fetch(`${API_BASE_URL}/chat`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                // Frontend sends 'chat_history' to match the backend
                body: JSON.stringify({
                    message: userMessage.text,
                    chat_history: historyForAPI,
                    user_id: user.uid
                })
            });

            if (response.ok) {
                const data = await response.json();
                const botMessage = {
                    id: Date.now() + 1,
                    text: data.response,
                    isBot: true,
                    timestamp: new Date(),
                    sources: data.sources || null
                };
                setMessages(prev => [...prev, botMessage]);
            } else {
                throw new Error('Error en la respuesta del servidor');
            }
        } catch (error) {
            console.error('Error sending message:', error);
            const errorMessage = {
                id: Date.now() + 1,
                text: "Lo siento, ha ocurrido un error. Por favor, inténtalo de nuevo más tarde.",
                isBot: true,
                timestamp: new Date(),
                isError: true
            };
            setMessages(prev => [...prev, errorMessage]);
        } finally {
            setIsLoading(false);
        }
    };

    const handleKeyPress = (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            sendMessage();
        }
    };

    const formatMessage = (text) => {
        return text
            .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
            .replace(/\*(.*?)\*/g, '<em>$1</em>')
            .replace(/\n/g, '<br/>');
    };

    const getExampleQuestions = () => [
        "¿Cuál es la jornada máxima de trabajo diurno?",
        "¿Cuántos días de vacaciones corresponden después de 3 años de servicio?",
        "¿Qué dice la ley sobre el despido de una mujer embarazada?"
    ];

    const handleExampleClick = (question) => {
        setInputMessage(question);
    };

    return (
        <div className="flex flex-col h-screen bg-gray-900 text-white">
            {/* Header */}
            <header className="flex items-center justify-between p-4 bg-gray-800 border-b border-gray-700">
                <div className="flex items-center">
                    <button
                        onClick={onBack}
                        className="flex items-center px-3 py-2 mr-4 text-gray-300 hover:text-white transition-colors"
                    >
                        <ArrowLeftIcon />
                    </button>
                    <ChatIcon />
                    <h1 className="ml-2 text-xl font-bold">Asistente Legal Virtual</h1>
                </div>
                <div className="flex items-center space-x-4">
                    <div className={`flex items-center px-3 py-1 rounded-full text-sm ${
                        ragStatus === 'ready' ? 'bg-green-900 text-green-300' :
                        ragStatus === 'loading' ? 'bg-yellow-900 text-yellow-300' :
                        'bg-red-900 text-red-300'
                    }`}>
                        {ragStatus === 'ready' ? '● Conectado' :
                         ragStatus === 'loading' ? '● Cargando...' :
                         '● Desconectado'}
                    </div>
                </div>
            </header>

            {/* Chat Messages */}
            <div
                ref={chatContainerRef}
                className="flex-1 overflow-y-auto p-4 space-y-4"
            >
                {ragStatus !== 'ready' && (
                    <div className="text-center p-8">
                        {ragStatus === 'loading' && (
                            <div className="text-yellow-400">
                                <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-yellow-400 mx-auto mb-4"></div>
                                <p>Inicializando el asistente legal...</p>
                                <p className="text-sm text-gray-400 mt-2">Esto puede tomar unos momentos</p>
                            </div>
                        )}
                        {ragStatus === 'error' && (
                            <div className="text-red-400">
                                <p className="text-lg mb-2">Error de conexión</p>
                                <p className="text-sm text-gray-400 mb-4">No se puede conectar con el servidor del asistente</p>
                                <button
                                    onClick={checkRagStatus}
                                    className="px-4 py-2 bg-red-600 hover:bg-red-700 rounded-md transition-colors"
                                >
                                    Reintentar
                                </button>
                            </div>
                        )}
                    </div>
                )}

                {ragStatus === 'ready' && (
                    <>
                        {messages.map((message) => (
                            <div key={message.id} className={`flex ${message.isBot ? 'justify-start' : 'justify-end'}`}>
                                <div className={`max-w-3xl p-4 rounded-lg ${
                                    message.isBot
                                        ? message.isError
                                            ? 'bg-red-900 border border-red-700'
                                            : 'bg-gray-800 border border-gray-700'
                                        : 'bg-indigo-600'
                                }`}>
                                    <div
                                        className="whitespace-pre-wrap"
                                        dangerouslySetInnerHTML={{
                                            __html: formatMessage(message.text)
                                        }}
                                    />
                                    {message.sources && (
                                        <div className="mt-4 pt-3 border-t border-gray-600">
                                            <p className="text-sm font-semibold text-gray-300 mb-2">Fuentes consultadas:</p>
                                            <div className="text-xs text-gray-400 bg-gray-900 p-3 rounded max-h-32 overflow-y-auto">
                                                {message.sources}
                                            </div>
                                        </div>
                                    )}
                                    <div className="text-xs text-gray-400 mt-2">
                                        {message.timestamp.toLocaleTimeString()}
                                    </div>
                                </div>
                            </div>
                        ))}

                        {isLoading && (
                            <div className="flex justify-start">
                                <div className="bg-gray-800 border border-gray-700 rounded-lg p-4">
                                    <div className="flex items-center space-x-2">
                                        <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-indigo-400"></div>
                                        <span className="text-gray-400">El asistente está escribiendo...</span>
                                    </div>
                                </div>
                            </div>
                        )}

                        {messages.length === 1 && (
                            <div className="mt-8">
                                <h3 className="text-lg font-semibold text-gray-300 mb-4">Preguntas de ejemplo:</h3>
                                <div className="space-y-2">
                                    {getExampleQuestions().map((question, index) => (
                                        <button
                                            key={index}
                                            onClick={() => handleExampleClick(question)}
                                            className="block w-full text-left p-3 bg-gray-800 hover:bg-gray-700 rounded-lg transition-colors text-sm border border-gray-600"
                                            disabled={isLoading}
                                        >
                                            {question}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}

                        <div ref={messagesEndRef} />
                    </>
                )}
            </div>

            {/* Input Area */}
            {ragStatus === 'ready' && (
                <div className="border-t border-gray-700 p-4 bg-gray-800">
                    <div className="flex space-x-4">
                        <div className="flex-1">
                            <textarea
                                value={inputMessage}
                                onChange={(e) => setInputMessage(e.target.value)}
                                onKeyPress={handleKeyPress}
                                placeholder="Escribe tu consulta aquí..."
                                className="w-full p-3 bg-gray-700 border border-gray-600 rounded-lg text-white placeholder-gray-400 resize-none focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                rows={1}
                                style={{ minHeight: '44px', maxHeight: '120px' }}
                                disabled={isLoading}
                            />
                        </div>
                        <button
                            onClick={sendMessage}
                            disabled={!inputMessage.trim() || isLoading}
                            className="px-6 py-3 bg-indigo-600 hover:bg-indigo-700 disabled:bg-gray-600 disabled:cursor-not-allowed rounded-lg font-semibold flex items-center space-x-2 transition-colors"
                        >
                            <SendIcon />
                            <span>Enviar</span>
                        </button>
                    </div>
                    <div className="mt-2 text-xs text-gray-400 text-center">
                        Las respuestas son generadas por IA y deben ser utilizadas como guía informativa, no como asesoría legal definitiva.
                    </div>
                </div>
            )}
        </div>
    );
}

// --- Admin Panel View ---
function Dashboard({ user }) {
    const [file, setFile] = useState(null);
    const [uploadProgress, setUploadProgress] = useState(0);
    const [filesList, setFilesList] = useState([]);
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(true);
    const [currentView, setCurrentView] = useState('dashboard'); // dashboard, chatbot

    useEffect(() => {
        setLoading(true);
        const q = query(collection(db, "files"), where("userId", "==", user.uid), orderBy("createdAt", "desc"));
        const unsubscribe = onSnapshot(q, (querySnapshot) => {
            const filesData = querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
            setFilesList(filesData);
            setLoading(false);
        });
        return unsubscribe;
    }, [user.uid]);

    const handleFileChange = (e) => {
        const selectedFile = e.target.files[0];
        if (selectedFile) {
            if (selectedFile.type !== "application/pdf") {
                setError("Error: Solo se permiten archivos PDF.");
                return;
            }
            if (selectedFile.size > 5 * 1024 * 1024) { // 5MB
                setError("Error: El archivo no debe exceder los 5MB.");
                return;
            }
            setFile(selectedFile);
            setError('');
        }
    };

    const handleUpload = () => {
        if (!file) return;

        const storageRef = ref(storage, `uploads/${user.uid}/${Date.now()}-${file.name}`);
        const uploadTask = uploadBytesResumable(storageRef, file);

        uploadTask.on('state_changed',
            (snapshot) => {
                const progress = (snapshot.bytesTransferred / snapshot.totalBytes) * 100;
                setUploadProgress(progress);
            },
            (error) => {
                console.error("Error al subir el archivo:", error);
                setError("Error al subir el archivo.");
            },
            () => {
                getDownloadURL(uploadTask.snapshot.ref).then(async (downloadURL) => {
                    await addDoc(collection(db, "files"), {
                        userId: user.uid,
                        name: file.name,
                        url: downloadURL,
                        createdAt: serverTimestamp(),
                    });
                    setFile(null);
                    setUploadProgress(0);
                });
            }
        );
    };

    const handleDeleteFile = async (fileId, fileUrl) => {
        // Use a custom modal in a real app instead of window.confirm
        if (window.confirm("¿Estás seguro de que quieres eliminar este archivo?")) {
            try {
                // Delete from Storage
                const fileRef = ref(storage, fileUrl);
                await deleteObject(fileRef);

                // Delete from Firestore
                await deleteDoc(doc(db, "files", fileId));
            } catch (error) {
                console.error("Error al eliminar el archivo:", error);
                setError("Error al eliminar el archivo.");
            }
        }
    };

    const handleLogout = () => {
        signOut(auth).catch((error) => {
            console.error("Error al cerrar sesión:", error);
        });
    };

    if (currentView === 'chatbot') {
        return <ChatBot user={user} onBack={() => setCurrentView('dashboard')} />;
    }

    return (
        <div className="flex flex-col h-screen bg-gray-900 text-white">
            <header className="flex items-center justify-between p-4 bg-gray-800 border-b border-gray-700">
                <div className="flex items-center">
                    <DashboardIcon />
                    <h1 className="ml-2 text-xl font-bold">Panel de Archivos</h1>
                </div>
                <div className="flex items-center space-x-4">
                    <button
                        onClick={() => setCurrentView('chatbot')}
                        className="flex items-center px-4 py-2 font-medium text-white bg-indigo-600 rounded-md hover:bg-indigo-700 transition-colors"
                    >
                        <ChatIcon />
                        <span className="ml-2">Asistente Legal</span>
                    </button>
                    <button onClick={handleLogout} className="flex items-center px-4 py-2 font-medium text-white bg-red-600 rounded-md hover:bg-red-700 transition-colors">
                        <LogoutIcon />
                        <span className="ml-2">Cerrar Sesión</span>
                    </button>
                </div>
            </header>
            <main className="flex-1 p-8 overflow-y-auto">
                <section className="mb-8 p-6 bg-gray-800 rounded-lg shadow-lg">
                    <h2 className="text-2xl font-semibold mb-4">Subir Archivo</h2>
                    <div className="flex items-center space-x-4">
                        <label className="flex-1">
                            <input type="file" onChange={handleFileChange} className="hidden" />
                            <div className="flex items-center justify-center p-4 bg-gray-700 rounded-md cursor-pointer hover:bg-gray-600 transition-colors">
                                <UploadIcon />
                                <span className="font-medium text-gray-300">
                                    {file ? file.name : "Seleccionar archivo (Max. 5MB, solo PDF)"}
                                </span>
                            </div>
                        </label>
                        <button onClick={handleUpload} disabled={!file || uploadProgress > 0}
                            className="px-6 py-3 bg-indigo-600 rounded-md font-semibold hover:bg-indigo-700 disabled:bg-gray-600 transition-colors">
                            Subir
                        </button>
                    </div>
                    {error && <p className="mt-2 text-sm text-red-400">{error}</p>}
                    {uploadProgress > 0 && uploadProgress < 100 && (
                        <div className="w-full bg-gray-700 rounded-full mt-4">
                            <div className="bg-indigo-500 text-xs font-medium text-blue-100 text-center p-0.5 leading-none rounded-full"
                                style={{ width: `${uploadProgress}%` }}>
                                {`${uploadProgress.toFixed(0)}%`}
                            </div>
                        </div>
                    )}
                </section>

                <section className="p-6 bg-gray-800 rounded-lg shadow-lg">
                    <h2 className="text-2xl font-semibold mb-4">Mis Archivos</h2>
                    {loading ? (
                        <p className="text-gray-400">Cargando archivos...</p>
                    ) : filesList.length === 0 ? (
                        <p className="text-gray-400">Aún no has subido ningún archivo.</p>
                    ) : (
                        <ul className="space-y-4">
                            {filesList.map(fileItem => (
                                <li key={fileItem.id} className="flex items-center justify-between p-4 bg-gray-700 rounded-md">
                                    <div className="flex items-center">
                                        <FilePdfIcon />
                                        <a href={fileItem.url} target="_blank" rel="noopener noreferrer" className="ml-4 font-medium text-indigo-400 hover:underline">
                                            {fileItem.name}
                                        </a>
                                    </div>
                                    <button onClick={() => handleDeleteFile(fileItem.id, fileItem.url)} className="p-2 text-red-400 hover:text-red-500 rounded-full transition-colors">
                                        <DeleteIcon />
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}
                </section>
            </main>
        </div>
    );
}

// --- Authentication View ---
function AuthComponent() {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [isLogin, setIsLogin] = useState(true);
    const [error, setError] = useState('');
    const [successMessage, setSuccessMessage] = useState('');

    const handleAuthAction = async (e) => {
        e.preventDefault();
        setError('');
        setSuccessMessage('');

        if (!email || !password) {
            setError("Por favor, completa todos los campos.");
            return;
        }

        try {
            if (isLogin) {
                await signInWithEmailAndPassword(auth, email, password);
            } else {
                await createUserWithEmailAndPassword(auth, email, password);
                setSuccessMessage("¡Cuenta creada con éxito! Ahora puedes iniciar sesión.");
                setIsLogin(true); // Switch to login view after successful registration
            }
        } catch (err) {
            setError(err.message);
        }
    };

    const handleForgotPassword = async () => {
        if (!email) {
            setError("Por favor, introduce tu email para restablecer la contraseña.");
            return;
        }
        try {
            await sendPasswordResetEmail(auth, email);
            setSuccessMessage("Se ha enviado un enlace para restablecer tu contraseña a tu correo.");
            setError('');
        } catch (err) {
            setError(err.message);
        }
    };

    return (
        <div className="min-h-screen bg-gray-900 flex items-center justify-center p-4">
            <div className="bg-gray-800 p-8 rounded-lg shadow-2xl max-w-md w-full">
                <h1 className="text-3xl font-bold text-white text-center mb-6">
                    {isLogin ? "Bienvenido" : "Crear Cuenta"}
                </h1>

                <form onSubmit={handleAuthAction}>
                    <div className="mb-4">
                        <label className="block text-gray-400 text-sm font-bold mb-2" htmlFor="email">
                            Correo Electrónico
                        </label>
                        <input
                            id="email"
                            type="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            className="shadow appearance-none border rounded w-full py-2 px-3 bg-gray-700 border-gray-600 text-white leading-tight focus:outline-none focus:ring-2 focus:ring-indigo-500"
                            placeholder="tu@email.com"
                        />
                    </div>
                    <div className="mb-6">
                        <label className="block text-gray-400 text-sm font-bold mb-2" htmlFor="password">
                            Contraseña
                        </label>
                        <input
                            id="password"
                            type="password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            className="shadow appearance-none border rounded w-full py-2 px-3 bg-gray-700 border-gray-600 text-white leading-tight focus:outline-none focus:ring-2 focus:ring-indigo-500"
                            placeholder="******************"
                        />
                    </div>

                    {error && <p className="text-red-500 text-xs italic mb-4">{error}</p>}
                    {successMessage && <p className="text-green-500 text-xs italic mb-4">{successMessage}</p>}

                    <div className="flex items-center justify-between">
                        <button type="submit" className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-2 px-4 rounded focus:outline-none focus:shadow-outline transition-colors">
                            {isLogin ? 'Iniciar Sesión' : 'Registrarse'}
                        </button>
                    </div>
                </form>

                <div className="text-center mt-4">
                    {isLogin && (
                        <button onClick={handleForgotPassword} className="font-medium text-indigo-400 hover:text-indigo-500">
                            ¿Olvidaste tu contraseña?
                        </button>
                    )}
                </div>

                <p className="mt-2 text-sm text-center text-gray-400">
                    {isLogin ? '¿No tienes una cuenta? ' : '¿Ya tienes una cuenta? '}
                    <button onClick={() => { setIsLogin(!isLogin); setError(''); setSuccessMessage(''); }} className="font-medium text-indigo-400 hover:text-indigo-500">
                        {isLogin ? 'Regístrate' : 'Inicia Sesión'}
                    </button>
                </p>
            </div>
        </div>
    );
}

// --- App Root Component ---
function App() {
    const [currentUser, setCurrentUser] = useState(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, (user) => {
            setCurrentUser(user);
            setLoading(false);
        });
        return () => unsubscribe();
    }, []);

    if (loading) {
        return (
            <div className="min-h-screen bg-gray-900 flex items-center justify-center">
                <h1 className="text-4xl font-bold text-white animate-pulse">Cargando Saturn AI...</h1>
            </div>
        );
    }

    return currentUser ? <Dashboard user={currentUser} /> : <AuthComponent />;
}

export default App;

