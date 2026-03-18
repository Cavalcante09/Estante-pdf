// --- 1. CONFIGURAÇÃO INICIAL ---
pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

let pdfDoc = null;
let paginaAtual = 1;
let renderizando = false;
let nomeFicheiroAtual = '';
let escalaAtual = 1.2; 
let rotacaoAtual = 0; 

const canvas = document.getElementById('pdf-render');
const ctx = canvas.getContext('2d');
const numPaginaInput = document.getElementById('num-pagina');
const totalPaginasSpan = document.getElementById('total-paginas');

// --- 2. BASE DE DADOS (INDEXEDDB) ---
let db;
const dbRequest = indexedDB.open("LeitorPDFDB", 1);

dbRequest.onupgradeneeded = function(evento) {
    db = evento.target.result;
    if (!db.objectStoreNames.contains("livros")) {
        db.createObjectStore("livros", { keyPath: "nome" });
    }
};

dbRequest.onsuccess = function(evento) {
    db = evento.target.result;
    carregarEstante();
};

function salvarLivroNoBanco(nome, dadosPdf, capaImageUrl) {
    const transacao = db.transaction(["livros"], "readwrite");
    const store = transacao.objectStore("livros");
    store.put({ nome: nome, dadosPdf: dadosPdf, paginaAtual: 1, capaImageUrl: capaImageUrl });
}

function atualizarPaginaNoBanco(nome, novaPagina) {
    if (!db) return;
    const transacao = db.transaction(["livros"], "readwrite");
    const store = transacao.objectStore("livros");
    const pedido = store.get(nome);

    pedido.onsuccess = function() {
        const livro = pedido.result;
        if (livro) {
            livro.paginaAtual = novaPagina;
            store.put(livro);
        }
    };
}

function atualizarCapaNoBanco(nome, urlCapa) {
    if (!db) return;
    const transacao = db.transaction(["livros"], "readwrite");
    const store = transacao.objectStore("livros");
    const pedido = store.get(nome);

    pedido.onsuccess = function() {
        const livro = pedido.result;
        if (livro) {
            livro.capaImageUrl = urlCapa;
            const atualizacao = store.put(livro);
            atualizacao.onsuccess = function() {
                const termoAtual = document.getElementById('input-pesquisa').value;
                carregarEstante(termoAtual);
            };
        }
    };
}

function excluirLivro(nome) {
    if (!confirm(`Tem a certeza que deseja eliminar o livro "${nome}" da sua estante?`)) return;

    const transacao = db.transaction(["livros"], "readwrite");
    const store = transacao.objectStore("livros");
    const pedido = store.delete(nome);

    pedido.onsuccess = function() {
        const termoAtual = document.getElementById('input-pesquisa').value;
        carregarEstante(termoAtual);
    };
}

// --- 3. LÓGICA DA ESTANTE (Ligeiro ajuste no texto) ---
function carregarEstante(termoPesquisa = '') {
    const transacao = db.transaction(["livros"], "readonly");
    const store = transacao.objectStore("livros");
    const pedido = store.getAll();

    pedido.onsuccess = function() {
        const todosOsLivros = pedido.result;
        const grid = document.getElementById('grid-livros');
        grid.innerHTML = '';

        const livrosFiltrados = todosOsLivros.filter(livro => 
            livro.nome.toLowerCase().includes(termoPesquisa.toLowerCase())
        );

        if (livrosFiltrados.length === 0) {
            if (todosOsLivros.length === 0) {
                // Texto de estante vazia ajustado
                grid.innerHTML = '<p style="color: #8d6e63; font-weight: bold; padding-top: 50px;">A sua estante está vazia. Adicione o seu primeiro livro!</p>';
            } else {
                grid.innerHTML = '<p style="color: #8d6e63; font-weight: bold; padding-top: 50px;">Nenhum livro encontrado com esse nome.</p>';
            }
            return;
        }

        livrosFiltrados.forEach(livro => {
            const card = document.createElement('div');
            card.className = 'livro-card';
            card.title = livro.nome;
            
            const btnExcluir = document.createElement('button');
            btnExcluir.className = 'btn-excluir';
            btnExcluir.innerHTML = '✖';
            btnExcluir.title = "Eliminar livro";
            
            btnExcluir.onclick = function(evento) {
                evento.stopPropagation();
                excluirLivro(livro.nome);
            };
            card.appendChild(btnExcluir);

            if (livro.capaImageUrl) {
                const img = document.createElement('img');
                img.src = livro.capaImageUrl;
                img.className = 'livro-capa';
                img.alt = `Capa de ${livro.nome}`;
                card.appendChild(img);
            } else {
                const avisoTexto = document.createElement('div');
                avisoTexto.className = 'livro-titulo-reserva';
                avisoTexto.innerHTML = `<span style="font-size:0.8em; color:#f39c12">A gerar...</span><br><br>${livro.nome.replace('.pdf', '')}`;
                card.appendChild(avisoTexto);
            }
            
            card.onclick = () => abrirLivro(livro);
            grid.appendChild(card);
        });
    };
}

document.getElementById('input-pesquisa').addEventListener('input', function(evento) {
    carregarEstante(evento.target.value); 
});

// --- 4. GERAÇÃO DE CAPA ---
async function gerarCapaPdf(dadosPdf) {
    try {
        const carregarTarefa = pdfjsLib.getDocument({ data: dadosPdf });
        const pdf = await carregarTarefa.promise;
        const pagina = await pdf.getPage(1);
        const canvasTemp = document.createElement('canvas');
        const ctxTemp = canvasTemp.getContext('2d');
        const viewport = pagina.getViewport({ scale: 0.3 });
        canvasTemp.height = viewport.height;
        canvasTemp.width = viewport.width;
        await pagina.render({ canvasContext: ctxTemp, viewport: viewport }).promise;
        const imageDataUrl = canvasTemp.toDataURL('image/jpeg', 0.8);
        pdf.destroy();
        return imageDataUrl;
    } catch (erro) {
        console.error("Erro ao gerar capa:", erro);
        return null;
    }
}

// --- 5. LÓGICA DO LEITOR ---
function abrirLivro(livro) {
    nomeFicheiroAtual = livro.nome;
    paginaAtual = livro.paginaAtual || 1;
    escalaAtual = 1.2; 
    rotacaoAtual = 0; 

    document.getElementById('tela-estante').style.display = 'none';
    document.getElementById('tela-leitura').style.display = 'block';

    pdfjsLib.getDocument(livro.dadosPdf).promise.then((novoPdf) => {
        pdfDoc = novoPdf;
        totalPaginasSpan.textContent = pdfDoc.numPages;
        renderizarPagina(paginaAtual);
    }).catch(erro => alert("Erro ao abrir o livro. O ficheiro pode estar corrompido."));
}

function renderizarPagina(num) {
    if(!pdfDoc) return;
    renderizando = true;
    pdfDoc.getPage(num).then((pagina) => {
        const viewport = pagina.getViewport({ scale: escalaAtual, rotation: rotacaoAtual });
        canvas.height = viewport.height;
        canvas.width = viewport.width;
        
        pagina.render({ canvasContext: ctx, viewport: viewport }).promise.then(() => {
            renderizando = false;
        });
        
        numPaginaInput.value = num;
        atualizarPaginaNoBanco(nomeFicheiroAtual, num);
    });
}

// --- 6. EVENTOS DOS BOTÕES E INPUTS ---

document.getElementById('btn-rodar').addEventListener('click', () => {
    rotacaoAtual = (rotacaoAtual + 90) % 360; 
    renderizarPagina(paginaAtual);
});

document.getElementById('btn-modo-noturno').addEventListener('click', function() {
    canvas.classList.toggle('pdf-dark-mode');
    const container = document.getElementById('canvas-container');
    
    if (canvas.classList.contains('pdf-dark-mode')) {
        this.innerHTML = '☀️ Claro'; 
        this.style.background = '#f39c12'; 
        container.style.backgroundColor = '#111'; 
    } else {
        this.innerHTML = '🌙 Escuro'; 
        this.style.background = '#007bff'; 
        container.style.backgroundColor = 'white'; 
    }
});

document.getElementById('btn-zoom-in').addEventListener('click', () => {
    if (escalaAtual >= 3.0) return; 
    escalaAtual += 0.2; 
    renderizarPagina(paginaAtual);
});

document.getElementById('btn-zoom-out').addEventListener('click', () => {
    if (escalaAtual <= 0.6) return; 
    escalaAtual -= 0.2; 
    renderizarPagina(paginaAtual);
});

document.getElementById('btn-voltar-estante').addEventListener('click', () => {
    document.getElementById('tela-leitura').style.display = 'none';
    document.getElementById('tela-estante').style.display = 'block';
    document.getElementById('input-pesquisa').value = '';
    carregarEstante();
});

document.getElementById('btn-anterior').addEventListener('click', () => {
    if (paginaAtual <= 1 || renderizando) return;
    paginaAtual--;
    renderizarPagina(paginaAtual);
});

document.getElementById('btn-proximo').addEventListener('click', () => {
    if (paginaAtual >= pdfDoc.numPages || renderizando) return;
    paginaAtual++;
    renderizarPagina(paginaAtual);
});

numPaginaInput.addEventListener('keyup', function(evento) {
    if (evento.key === 'Enter') this.blur(); 
});

numPaginaInput.addEventListener('change', function() {
    if (!pdfDoc || renderizando) return;
    let novaPagina = parseInt(this.value);
    if (isNaN(novaPagina) || novaPagina < 1) novaPagina = 1;
    if (novaPagina > pdfDoc.numPages) novaPagina = pdfDoc.numPages;

    if (novaPagina !== paginaAtual) {
        paginaAtual = novaPagina;
        renderizarPagina(paginaAtual);
    } else {
        this.value = paginaAtual;
    }
});

// --- UPLOAD SUPER RÁPIDO ---
document.getElementById('upload-pdf').addEventListener('change', function(evento) {
    const arquivo = evento.target.files[0];
    if (!arquivo || arquivo.type !== 'application/pdf') return;

    const leitor = new FileReader();

    leitor.onload = function() {
        const dadosBinarios = new Uint8Array(this.result);
        
        salvarLivroNoBanco(arquivo.name, dadosBinarios, null);
        
        document.getElementById('input-pesquisa').value = '';
        carregarEstante();
        evento.target.value = ''; 
        
        gerarCapaPdf(dadosBinarios).then(urlCapa => {
            if (urlCapa) atualizarCapaNoBanco(arquivo.name, urlCapa);
        });
    };
    
    leitor.readAsArrayBuffer(arquivo);
});