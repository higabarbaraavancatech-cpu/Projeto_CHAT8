// CONFIGURAÇÃO FIREBASE
const firebaseConfig = {
    apiKey: "AIzaSyAK0q1BPQxvrh8Kf6BfwfF0cA1PoDPdU2o",
    authDomain: "projetochat-d21b0.firebaseapp.com",
    projectId: "projetochat-d21b0",
    storageBucket: "projetochat-d21b0.firebasestorage.app",
    messagingSenderId: "335302392156",
    appId: "1:335302392156:web:369777fd66a0dff9072999"
};

firebase.initializeApp(firebaseConfig);
const db = firebase.firestore();

// WEBRTC - Servidores STUN/TURN públicos para ultrapassar NATs e Firewalls de Redes Móveis (4G/5G)
const rtcConfig = {
    iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' },
        { urls: 'stun:stun2.l.google.com:19302' },
        { urls: 'stun:stun3.l.google.com:19302' },
        { urls: 'stun:stun4.l.google.com:19302' },
        { urls: 'stun:global.stun.twilio.com:3478' }
    ],
    iceCandidatePoolSize: 10
};

// DOM
const authScreen = document.getElementById('auth-screen');
const chatScreen = document.getElementById('chat-screen');
const authUsername = document.getElementById('auth-username');
const authPassword = document.getElementById('auth-password');
const strengthMeter = document.getElementById('strength-meter');
const strengthText = document.getElementById('strength-text');
const btnLogin = document.getElementById('btn-login');
const btnRegister = document.getElementById('btn-register');

const chatTargetName = document.getElementById('chat-target-name');
const chatTargetStatus = document.getElementById('chat-target-status');
const callActions = document.getElementById('call-actions');
const inputArea = document.getElementById('input-area');
const btnBack = document.getElementById('btn-back');

const campoTexto = document.getElementById('message');
const btnEnviar = document.getElementById('send-btn');
const caixaMensagens = document.getElementById('chat-box');
const imageInput = document.getElementById('image-input');

const btnEmoji = document.getElementById('btn-emoji');
const emojiPicker = document.getElementById('emoji-picker');
const btnRecord = document.getElementById('btn-record');
const searchContact = document.getElementById('search-contact');
const contactsList = document.getElementById('contacts-list');
const btnSearchUser = document.getElementById('btn-search-user');
const searchResultsList = document.getElementById('search-results-list');

// CHAMADAS WEBRTC & CONTROLES
const btnCallVoice = document.getElementById('btn-call-voice');
const btnCallVideo = document.getElementById('btn-call-video');
const callModal = document.getElementById('call-modal');
const btnHangup = document.getElementById('btn-hangup');
const btnAnswer = document.getElementById('btn-answer');
const btnToggleMic = document.getElementById('btn-toggle-mic');
const btnToggleCam = document.getElementById('btn-toggle-cam');
const callStatus = document.getElementById('call-status');
const localVideo = document.getElementById('local-video');
const remoteVideo = document.getElementById('remote-video');

let currentUser = "";
let selectedUser = "";
let currentChatId = "";
let currentCallDocId = "";
let unsubscribeChat = null;

let mediaRecorder;
let audioChunks = [];
let peerConnection;
let localStream;
let remoteStream;
let recordedAudioType = "";

// ==========================================
// 1. AUTENTICAÇÃO E MEDIDOR DE SENHA
// ==========================================
authPassword.addEventListener('input', () => {
    const pass = authPassword.value;
    let score = 0;
    if (pass.length > 5) score++;
    if (pass.length > 8) score++;
    if (/[A-Z]/.test(pass)) score++;
    if (/[0-9]/.test(pass)) score++;
    if (/[^A-Za-z0-9]/.test(pass)) score++;

    switch (score) {
        case 0: case 1: case 2:
            strengthMeter.style.width = '33%'; strengthMeter.style.background = '#ef4444';
            strengthText.innerText = 'Nível: Fraca'; break;
        case 3: case 4:
            strengthMeter.style.width = '66%'; strengthMeter.style.background = '#f59e0b';
            strengthText.innerText = 'Nível: Média'; break;
        case 5:
            strengthMeter.style.width = '100%'; strengthMeter.style.background = '#10b981';
            strengthText.innerText = 'Nível: Forte!'; break;
    }
});

function entrarNoChat(user) {
    currentUser = user;
    authScreen.classList.add('hidden');
    chatScreen.classList.remove('hidden');
    document.getElementById('current-user-display').innerText = `👤 ${currentUser}`;

    atualizarStatusOnline(true);
    carregarContatos();
    escutarChamadasRecebidas();

    window.addEventListener('beforeunload', () => atualizarStatusOnline(false));
}

btnLogin.addEventListener('click', () => {
    const user = authUsername.value.trim();
    const pass = authPassword.value;
    if (!user || !pass) return alert('Preencha seu usuário e senha!');

    db.collection("usuarios").doc(user).get().then((doc) => {
        if (doc.exists && doc.data().senha === pass) {
            entrarNoChat(user);
        } else {
            alert('Usuário ou senha inválidos!');
        }
    });
});

btnRegister.addEventListener('click', () => {
    const user = authUsername.value.trim();
    const pass = authPassword.value;
    if (!user || !pass) return alert('Preencha usuário e senha!');

    const userRef = db.collection("usuarios").doc(user);
    userRef.get().then((doc) => {
        if (doc.exists) {
            alert('Usuário já existe!');
        } else {
            userRef.set({ nome: user, senha: pass, online: true, vistoPorUltimo: firebase.firestore.FieldValue.serverTimestamp() })
                .then(() => entrarNoChat(user));
        }
    });
});

// ==========================================
// 2. SISTEMA DE BUSCA, ADIÇÃO & CONTATOS
// ==========================================
function atualizarStatusOnline(status) {
    if (!currentUser) return;
    db.collection("usuarios").doc(currentUser).update({
        online: status,
        vistoPorUltimo: firebase.firestore.FieldValue.serverTimestamp()
    });
}

function obterChatId(user1, user2) {
    return [user1, user2].sort().join('_');
}

function carregarContatos() {
    db.collection("usuarios")
        .doc(currentUser)
        .collection("meus_contatos")
        .onSnapshot(snapshot => {
            contactsList.innerHTML = "";
            if (snapshot.empty) {
                contactsList.innerHTML = `<small style="color:#94a3b8; padding:5px;">Nenhum contato adicionado ainda.</small>`;
                return;
            }

            snapshot.forEach(docContato => {
                const contatoNome = docContato.id;

                db.collection("usuarios").doc(contatoNome).onSnapshot(doc => {
                    if (doc.exists) {
                        const data = doc.data();
                        let item = document.getElementById(`contact-item-${data.nome}`);

                        if (!item) {
                            item = document.createElement('div');
                            item.id = `contact-item-${data.nome}`;
                            contactsList.appendChild(item);
                        }

                        item.className = `contact-item ${selectedUser === data.nome ? 'active' : ''}`;

                        const statusClass = data.online ? 'online' : 'offline';
                        let horaVisto = "";
                        if (data.vistoPorUltimo) {
                            const dataObj = data.vistoPorUltimo.toDate ? data.vistoPorUltimo.toDate() : new Date(data.vistoPorUltimo);
                            horaVisto = dataObj.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
                        }

                        item.innerHTML = `
                            <div><span class="status-badge ${statusClass}"></span><strong>${data.nome}</strong></div>
                            <span class="last-seen">${data.online ? 'Online agora' : 'Visto às ' + horaVisto}</span>
                        `;

                        item.onclick = () => abrirChatPrivado(data.nome, data.online);
                    }
                });
            });
        });
}

btnSearchUser.addEventListener('click', buscarUsuarioParaAdicionar);
searchContact.addEventListener('keypress', (e) => e.key === 'Enter' && buscarUsuarioParaAdicionar());

function buscarUsuarioParaAdicionar() {
    const termo = searchContact.value.trim();
    if (!termo) {
        searchResultsList.classList.add('hidden');
        return;
    }

    if (termo === currentUser) {
        alert("Você não pode adicionar a si mesmo!");
        return;
    }

    db.collection("usuarios").doc(termo).get().then(doc => {
        searchResultsList.innerHTML = "";
        searchResultsList.classList.remove('hidden');

        if (doc.exists) {
            const data = doc.data();
            const div = document.createElement('div');
            div.className = 'contact-item';
            div.style.background = '#e0f2fe';
            div.innerHTML = `
                <div style="display:flex; justify-content:space-between; align-items:center;">
                    <strong>👤 ${data.nome}</strong>
                    <button id="btn-add-${data.nome}" class="btn-primary" style="padding: 4px 8px; font-size: 0.75rem;">+ Adicionar</button>
                </div>
            `;
            searchResultsList.appendChild(div);

            document.getElementById(`btn-add-${data.nome}`).onclick = () => adicionarContato(data.nome);
        } else {
            searchResultsList.innerHTML = `<small style="color:#ef4444; padding:5px;">Usuário "${termo}" não encontrado.</small>`;
        }
    });
}

function adicionarContato(nomeContato) {
    const batch = db.batch();

    const meuRef = db.collection("usuarios").doc(currentUser).collection("meus_contatos").doc(nomeContato);
    batch.set(meuRef, { adicionadoEm: firebase.firestore.FieldValue.serverTimestamp() });

    const outroRef = db.collection("usuarios").doc(nomeContato).collection("meus_contatos").doc(currentUser);
    batch.set(outroRef, { adicionadoEm: firebase.firestore.FieldValue.serverTimestamp() });

    batch.commit().then(() => {
        alert(`Contato ${nomeContato} adicionado com sucesso!`);
        searchContact.value = "";
        searchResultsList.classList.add('hidden');
    }).catch(err => {
        console.error("Erro ao adicionar contato:", err);
    });
}

function abrirChatPrivado(nomeDestino, isOnline) {
    selectedUser = nomeDestino;
    currentChatId = obterChatId(currentUser, selectedUser);

    chatTargetName.innerText = `💬 ${selectedUser}`;
    chatTargetStatus.innerText = isOnline ? 'Online agora' : 'Offline';

    callActions.classList.remove('hidden');
    inputArea.classList.remove('hidden');

    chatScreen.classList.add('mobile-chat-active');
    btnBack.classList.remove('hidden');

    carregarContatos();
    abrirEscutaMensagensPrivadas();
}

btnBack.addEventListener('click', () => {
    chatScreen.classList.remove('mobile-chat-active');
    selectedUser = "";
    currentChatId = "";
    if (unsubscribeChat) unsubscribeChat();

    chatTargetName.innerText = "Selecione um contato";
    chatTargetStatus.innerText = "Clique em alguém na lista ao lado";
    callActions.classList.add('hidden');
    inputArea.classList.add('hidden');
    btnBack.classList.add('hidden');
    caixaMensagens.innerHTML = '';
});

// ==========================================
// 3. CHAT PRIVADO
// ==========================================
function abrirEscutaMensagensPrivadas() {
    if (unsubscribeChat) unsubscribeChat();

    unsubscribeChat = db.collection("chats_privados")
        .doc(currentChatId)
        .collection("mensagens")
        .orderBy("criadoEm", "asc")
        .onSnapshot(snapshot => {
            caixaMensagens.innerHTML = '';
            snapshot.forEach(doc => {
                const msg = doc.data();
                const div = document.createElement('div');
                div.className = `msg ${msg.autor === currentUser ? 'my-msg' : ''}`;

                let HTML = `<small style="display:block;font-size:0.7em;font-weight:bold;">${msg.autor}</small>`;
                if (msg.texto) HTML += `<span>${msg.texto}</span>`;
                if (msg.imagem) HTML += `<img src="${msg.imagem}" class="msg-img" />`;
                if (msg.audio) HTML += `<audio src="${msg.audio}" controls playsinline preload="metadata"></audio>`;

                div.innerHTML = HTML;
                caixaMensagens.appendChild(div);
            });
            caixaMensagens.scrollTop = caixaMensagens.scrollHeight;
        });
}

function enviarMensagem() {
    const texto = campoTexto.value.trim();
    if (!texto || !currentChatId) return;
    enviarParaFirestorePrivado({ texto });
    campoTexto.value = '';
}

function enviarParaFirestorePrivado(conteudo) {
    db.collection("chats_privados")
        .doc(currentChatId)
        .collection("mensagens")
        .add({
            autor: currentUser,
            ...conteudo,
            criadoEm: firebase.firestore.FieldValue.serverTimestamp()
        });
}

btnEnviar.addEventListener('click', enviarMensagem);
campoTexto.addEventListener('keypress', (e) => e.key === 'Enter' && enviarMensagem());

btnEmoji.addEventListener('click', () => emojiPicker.classList.toggle('hidden'));
emojiPicker.addEventListener('click', (e) => {
    if (e.target.tagName === 'SPAN') {
        campoTexto.value += e.target.innerText;
        emojiPicker.classList.add('hidden');
    }
});

function getSupportedMimeType() {
    const types = [
        'audio/mp4',
        'audio/aac',
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/ogg'
    ];
    for (let type of types) {
        if (MediaRecorder.isTypeSupported(type)) return type;
    }
    return '';
}

btnRecord.addEventListener('click', async () => {
    if (mediaRecorder && mediaRecorder.state === "recording") {
        mediaRecorder.stop();
        btnRecord.classList.remove('recording');
    } else {
        try {
            const stream = await navigator.mediaDevices.getUserMedia({
                audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
            });

            recordedAudioType = getSupportedMimeType();
            const options = recordedAudioType ? { mimeType: recordedAudioType } : {};

            mediaRecorder = new MediaRecorder(stream, options);
            audioChunks = [];

            mediaRecorder.ondataavailable = e => {
                if (e.data.size > 0) audioChunks.push(e.data);
            };

            mediaRecorder.onstop = () => {
                stream.getTracks().forEach(track => track.stop());

                const typeToUse = recordedAudioType || 'audio/mp4';
                const audioBlob = new Blob(audioChunks, { type: typeToUse });
                const reader = new FileReader();

                reader.readAsDataURL(audioBlob);
                reader.onloadend = () => {
                    enviarParaFirestorePrivado({ audio: reader.result });
                };
            };

            mediaRecorder.start();
            btnRecord.classList.add('recording');
        } catch (err) {
            alert("Não foi possível acessar o microfone.");
            console.error(err);
        }
    }
});

imageInput.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (file) {
        const reader = new FileReader();
        reader.onload = () => enviarParaFirestorePrivado({ imagem: reader.result });
        reader.readAsDataURL(file);
    }
});

// ==========================================
// 4. CHAMADAS WEBRTC (CORREÇÃO DE VÍDEO REMOTO)
// ==========================================
function obterMediaStreamMobile(comVideo) {
    const constraints = {
        audio: { echoCancellation: true, noiseSuppression: true },
        video: comVideo ? { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } } : false
    };
    return navigator.mediaDevices.getUserMedia(constraints);
}

async function iniciarChamadaPrivada(comVideo = true) {
    if (!selectedUser) return alert("Selecione um contato para ligar.");

    try {
        callModal.classList.remove('hidden');
        btnAnswer.classList.add('hidden');
        callStatus.innerText = `Ligando para ${selectedUser}...`;

        if (!comVideo) {
            btnToggleCam.classList.add('muted');
            btnToggleCam.innerHTML = `<i class="fa-solid fa-video-slash"></i>`;
        } else {
            btnToggleCam.classList.remove('muted');
            btnToggleCam.innerHTML = `<i class="fa-solid fa-video"></i>`;
        }

        localStream = await obterMediaStreamMobile(comVideo);
        remoteStream = new MediaStream();

        localVideo.srcObject = localStream;
        remoteVideo.srcObject = remoteStream;

        localVideo.play().catch(e => console.log(e));

        peerConnection = new RTCPeerConnection(rtcConfig);

        localStream.getTracks().forEach(track => {
            peerConnection.addTrack(track, localStream);
        });

        peerConnection.ontrack = event => {
            event.streams[0].getTracks().forEach(track => {
                remoteStream.addTrack(track);
            });
            remoteVideo.play().catch(e => console.log(e));
        };

        const callDoc = db.collection('calls').doc();
        currentCallDocId = callDoc.id;

        const offerCandidates = callDoc.collection('offerCandidates');
        const answerCandidates = callDoc.collection('answerCandidates');

        peerConnection.onicecandidate = event => {
            event.candidate && offerCandidates.add(event.candidate.toJSON());
        };

        const offerDescription = await peerConnection.createOffer();
        await peerConnection.setLocalDescription(offerDescription);

        await callDoc.set({
            de: currentUser,
            para: selectedUser,
            tipo: comVideo ? 'video' : 'voz',
            status: 'chama',
            offer: { type: offerDescription.type, sdp: offerDescription.sdp }
        });

        callDoc.onSnapshot(snapshot => {
            const data = snapshot.data();
            if (peerConnection && !peerConnection.currentRemoteDescription && data?.answer) {
                callStatus.innerText = "Em chamada...";
                const answerDescription = new RTCSessionDescription(data.answer);
                peerConnection.setRemoteDescription(answerDescription);
            }
            if (data?.status === 'encerrada') {
                encerrarChamadaLocal();
            }
        });

        answerCandidates.onSnapshot(snapshot => {
            snapshot.docChanges().forEach(change => {
                if (change.type === 'added') {
                    peerConnection.addIceCandidate(new RTCIceCandidate(change.doc.data()));
                }
            });
        });

    } catch (err) {
        alert("Erro ao acessar câmera ou microfone.");
        console.error(err);
        encerrarChamadaLocal();
    }
}

function escutarChamadasRecebidas() {
    db.collection('calls')
        .where('para', '==', currentUser)
        .where('status', '==', 'chama')
        .onSnapshot(snapshot => {
            snapshot.docChanges().forEach(async change => {
                if (change.type === 'added') {
                    const data = change.doc.data();
                    currentCallDocId = change.doc.id;

                    callModal.classList.remove('hidden');
                    btnAnswer.classList.remove('hidden');
                    callStatus.innerText = `${data.de} está te ligando por ${data.tipo}...`;

                    btnAnswer.onclick = () => atenderChamada(data);
                }
            });
        });
}

async function atenderChamada(data) {
    try {
        btnAnswer.classList.add('hidden');
        callStatus.innerText = "Conectando...";

        const comVideo = data.tipo === 'video';
        if (!comVideo) {
            btnToggleCam.classList.add('muted');
            btnToggleCam.innerHTML = `<i class="fa-solid fa-video-slash"></i>`;
        }

        localStream = await obterMediaStreamMobile(comVideo);
        remoteStream = new MediaStream();

        localVideo.srcObject = localStream;
        remoteVideo.srcObject = remoteStream;

        localVideo.play().catch(e => console.log(e));

        peerConnection = new RTCPeerConnection(rtcConfig);

        localStream.getTracks().forEach(track => {
            peerConnection.addTrack(track, localStream);
        });

        peerConnection.ontrack = event => {
            event.streams[0].getTracks().forEach(track => {
                remoteStream.addTrack(track);
            });
            remoteVideo.play().catch(e => console.log(e));
        };

        const callDoc = db.collection('calls').doc(currentCallDocId);
        const answerCandidates = callDoc.collection('answerCandidates');
        const offerCandidates = callDoc.collection('offerCandidates');

        peerConnection.onicecandidate = event => {
            event.candidate && answerCandidates.add(event.candidate.toJSON());
        };

        await peerConnection.setRemoteDescription(new RTCSessionDescription(data.offer));

        const answerDescription = await peerConnection.createAnswer();
        await peerConnection.setLocalDescription(answerDescription);

        await callDoc.update({
            answer: { type: answerDescription.type, sdp: answerDescription.sdp },
            status: 'em_andamento'
        });

        offerCandidates.onSnapshot(snapshot => {
            snapshot.docChanges().forEach(change => {
                if (change.type === 'added') {
                    peerConnection.addIceCandidate(new RTCIceCandidate(change.doc.data()));
                }
            });
        });

        callDoc.onSnapshot(snapshot => {
            const docData = snapshot.data();
            if (docData?.status === 'encerrada') {
                encerrarChamadaLocal();
            }
        });

    } catch (err) {
        alert("Erro ao atender chamada.");
        console.error(err);
        encerrarChamadaLocal();
    }
}

// ALTERNAR MICROFONE
btnToggleMic.addEventListener('click', () => {
    if (!localStream) return;
    const audioTrack = localStream.getAudioTracks()[0];
    if (audioTrack) {
        audioTrack.enabled = !audioTrack.enabled;
        if (audioTrack.enabled) {
            btnToggleMic.classList.remove('muted');
            btnToggleMic.innerHTML = `<i class="fa-solid fa-microphone"></i>`;
        } else {
            btnToggleMic.classList.add('muted');
            btnToggleMic.innerHTML = `<i class="fa-solid fa-microphone-slash"></i>`;
        }
    }
});

// ALTERNAR CÂMERA
btnToggleCam.addEventListener('click', async () => {
    if (!localStream) return;

    let videoTrack = localStream.getVideoTracks()[0];

    if (!videoTrack) {
        try {
            const videoStream = await navigator.mediaDevices.getUserMedia({
                video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } }
            });
            videoTrack = videoStream.getVideoTracks()[0];

            localStream.addTrack(videoTrack);
            if (peerConnection) {
                const sender = peerConnection.getSenders().find(s => s.track && s.track.kind === 'video');
                if (sender) {
                    sender.replaceTrack(videoTrack);
                } else {
                    peerConnection.addTrack(videoTrack, localStream);
                }

                const offer = await peerConnection.createOffer();
                await peerConnection.setLocalDescription(offer);
                if (currentCallDocId) {
                    db.collection('calls').doc(currentCallDocId).update({
                        offer: { type: offer.type, sdp: offer.sdp },
                        tipo: 'video'
                    });
                }
            }
            localVideo.srcObject = localStream;
            btnToggleCam.classList.remove('muted');
            btnToggleCam.innerHTML = `<i class="fa-solid fa-video"></i>`;
        } catch (err) {
            alert("Não foi possível acessar a câmera.");
            console.error(err);
        }
    } else {
        videoTrack.enabled = !videoTrack.enabled;
        if (videoTrack.enabled) {
            btnToggleCam.classList.remove('muted');
            btnToggleCam.innerHTML = `<i class="fa-solid fa-video"></i>`;
        } else {
            btnToggleCam.classList.add('muted');
            btnToggleCam.innerHTML = `<i class="fa-solid fa-video-slash"></i>`;
        }
    }
});

function encerrarChamadaLocal() {
    if (peerConnection) {
        peerConnection.close();
        peerConnection = null;
    }
    if (localStream) {
        localStream.getTracks().forEach(track => track.stop());
        localStream = null;
    }
    if (remoteStream) {
        remoteStream.getTracks().forEach(track => track.stop());
        remoteStream = null;
    }
    if (currentCallDocId) {
        db.collection('calls').doc(currentCallDocId).update({ status: 'encerrada' }).catch(() => { });
    }

    btnToggleMic.classList.remove('muted');
    btnToggleMic.innerHTML = `<i class="fa-solid fa-microphone"></i>`;
    btnToggleCam.classList.remove('muted');
    btnToggleCam.innerHTML = `<i class="fa-solid fa-video"></i>`;

    callModal.classList.add('hidden');
}

btnCallVoice.addEventListener('click', () => iniciarChamadaPrivada(false));
btnCallVideo.addEventListener('click', () => iniciarChamadaPrivada(true));
btnHangup.addEventListener('click', encerrarChamadaLocal);