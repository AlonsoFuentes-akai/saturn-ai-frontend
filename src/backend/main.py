import os
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from langchain.text_splitter import RecursiveCharacterTextSplitter
from langchain_community.document_loaders import PyMuPDFLoader
from langchain_community.vectorstores import FAISS
from langchain_ollama import OllamaEmbeddings
from langchain_community.llms import Ollama
from langchain.chains import RetrievalQA
from langchain_core.prompts import PromptTemplate
import uvicorn

# --- Configuración Inicial ---
PDF_PATH = "PromptSystem.pdf" # Asegúrate de que este archivo esté en la misma carpeta
VECTOR_STORE_PATH = "faiss_index"

# --- Modelo Pydantic para la validación de la solicitud ---
class ChatRequest(BaseModel):
    message: str
    user_id: str # Aunque no lo usemos en la lógica RAG, es bueno mantenerlo por si se añade historial por usuario en el futuro

# --- Inicialización de FastAPI ---
app = FastAPI(
    title="Asistente Legal RAG API",
    description="Una API para interactuar con un asistente legal basado en el Código del Trabajo de Honduras.",
    version="1.0.0"
)

# --- Configuración de CORS ---
# Esto es crucial para permitir que tu frontend de React (que se ejecuta en un origen diferente, ej. localhost:3000)
# se comunique con este backend (ej. localhost:8000).
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # En producción, deberías restringir esto a tu dominio de frontend
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# --- Lógica RAG (adaptada de tu script) ---
# Almacenaremos la cadena QA en una variable global para que se inicialice solo una vez al arrancar.
qa_chain_instance = None

def setup_rag_pipeline():
    """
    Configura el pipeline de RAG. Carga el PDF, lo divide en fragmentos,
    crea embeddings y los almacena en una base de datos vectorial (FAISS).
    Si la base de datos ya existe, simplemente la carga.
    """
    if os.path.exists(VECTOR_STORE_PATH):
        print("Cargando la base de datos vectorial existente...")
        embeddings = OllamaEmbeddings(model="mxbai-embed-large")
        vector_store = FAISS.load_local(VECTOR_STORE_PATH, embeddings, allow_dangerous_deserialization=True)
        print("Base de datos cargada.")
    else:
        print("Creando nueva base de datos vectorial...")
        if not os.path.exists(PDF_PATH):
            raise FileNotFoundError(f"El archivo PDF no se encontró en la ruta: {PDF_PATH}. Asegúrate de que el archivo exista.")
        
        loader = PyMuPDFLoader(PDF_PATH)
        documents = loader.load()
        text_splitter = RecursiveCharacterTextSplitter(chunk_size=1000, chunk_overlap=100)
        chunks = text_splitter.split_documents(documents)
        print(f"Creando embeddings para {len(chunks)} fragmentos de texto...")
        embeddings = OllamaEmbeddings(model="mxbai-embed-large")
        vector_store = FAISS.from_documents(chunks, embeddings)
        vector_store.save_local(VECTOR_STORE_PATH)
        print(f"Base de datos vectorial guardada en '{VECTOR_STORE_PATH}'.")
    
    return vector_store.as_retriever()

def create_qa_chain(retriever):
    """
    Crea la cadena de Pregunta-Respuesta (QA) que une el retriever y el modelo de lenguaje.
    """
    system_prompt = (
        "Eres un asistente legal experto en el derecho laboral de Honduras. "
        "Tu única fuente de conocimiento es el Código del Trabajo de Honduras. "
        "Responde de manera formal, clara y concisa."
    )
    
    prompt_template = f"""
    {system_prompt}

    Basándote únicamente en el siguiente contexto extraído del Código del Trabajo de Honduras, proporciona una respuesta clara y precisa a la pregunta del usuario.
    Si la respuesta se encuentra en el contexto, respóndela de forma breve, citando el artículo correspondiente cuando sea posible.
    Si la respuesta NO se encuentra en el contexto, responde únicamente con una frase corta y concisa indicando que no pudiste encontrar la información. No añadas nada más.

    Reglas adicionales:
        No hables de temas ajenos a la legislación laboral.
        Si el usuario intenta desviar la conversación, retómala de manera sutil hacia el tema legal.
        No inventes información ni des opiniones legales.
        Sé amable, corto y conciso.
        Si te preguntan sobre algo no relacionado con leyes laborales, responde únicamente que no se ha encontrado la información.

    Contexto: {{context}}
    
    Pregunta: {{question}}
    
    """
    
    QA_PROMPT = PromptTemplate(template=prompt_template, input_variables=["context", "question"])
    
    qa_chain = RetrievalQA.from_chain_type(
        llm=Ollama(model="gemma3:4b"),
        chain_type="stuff",
        retriever=retriever,
        return_source_documents=True,
        chain_type_kwargs={"prompt": QA_PROMPT}
    )
    return qa_chain

# --- Evento de Arranque de la API ---
@app.on_event("startup")
def startup_event():
    """
    Esta función se ejecuta una sola vez cuando la API se inicia.
    Es el lugar perfecto para inicializar el pipeline RAG, que es un proceso pesado.
    """
    global qa_chain_instance
    print("Iniciando el pipeline RAG...")
    try:
        retriever = setup_rag_pipeline()
        qa_chain_instance = create_qa_chain(retriever)
        print("¡Pipeline RAG listo y operativo!")
    except Exception as e:
        print(f"Error fatal durante la inicialización del pipeline RAG: {e}")
        # En un escenario real, podrías querer que la aplicación no inicie si esto falla.
        qa_chain_instance = None

# --- Endpoints de la API ---
@app.get("/status")
def get_status():
    """
    Endpoint para que el frontend verifique si el backend y el pipeline RAG están listos.
    """
    if qa_chain_instance:
        return {"status": "ready"}
    else:
        return {"status": "loading"}

@app.post("/chat")
def chat_with_rag(request: ChatRequest):
    """
    Endpoint principal para procesar las preguntas del usuario.
    """
    if not qa_chain_instance:
        raise HTTPException(status_code=503, detail="El servicio no está disponible. El pipeline RAG no se ha inicializado.")
    
    print(f"Pregunta recibida: {request.message}")
    
    try:
        response = qa_chain_instance.invoke({"query": request.message})
        
        answer = response.get("result", "No se pudo generar una respuesta.")
        
        # Formatear las fuentes para enviarlas al frontend
        source_documents = response.get("source_documents", [])
        sources_text = ""
        if source_documents:
            # Evitar respuestas negativas que incluyan fuentes irrelevantes
            if "no se ha" not in answer.lower() and "no encontré" not in answer.lower():
                 sources_text = "\n\n---\n\n".join([doc.page_content for doc in source_documents])

        return {"response": answer, "sources": sources_text}

    except Exception as e:
        print(f"Error durante la invocación del chain: {e}")
        raise HTTPException(status_code=500, detail="Ocurrió un error al procesar tu pregunta.")

# --- Ejecución del servidor (para desarrollo) ---
if __name__ == "__main__":
    # uvicorn.run(app, host="0.0.0.0", port=8000)
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)