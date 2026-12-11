/* Ijmatics tutor reliability patch — review-only staging helper.
 * This file intentionally does not call a provider, change endpoints, or deploy.
 *
 * Integration notes for setupLiveTutor(id):
 * 1. Add the state below beside the existing live tutor state variables.
 * 2. Replace pc.onconnectionstatechange with bindConnectionRecovery().
 * 3. Call preservePartialReply() before closing the data channel in stopSession().
 * 4. Replace channel.onmessage with the response-event handler below.
 *
 * Keep the existing server-enforced session limits. Do not increase session time
 * until the provider cost and server-side quota have been confirmed.
 */
export function createIjmaticsTutorRecovery({ setStatus, stopSession, addMessage }) {
  let disconnectGraceTimer = null;
  let assistantText = '';

  function clearRecoveryTimer() {
    if (disconnectGraceTimer) {
      clearTimeout(disconnectGraceTimer);
      disconnectGraceTimer = null;
    }
  }

  function bindConnectionRecovery(peerConnection, isConnected) {
    peerConnection.onconnectionstatechange = () => {
      if (!isConnected()) return;
      const state = peerConnection.connectionState;

      if (state === 'connected') {
        clearRecoveryTimer();
        setStatus('Voice tutor connected. If audio pauses, you can still type a question.');
        return;
      }

      if (state === 'disconnected' && !disconnectGraceTimer) {
        setStatus('Network interrupted. Trying to recover the voice connection…');
        disconnectGraceTimer = setTimeout(() => {
          disconnectGraceTimer = null;
          if (isConnected() && peerConnection.connectionState !== 'connected') {
            stopSession('The network connection could not recover. Your chat remains visible; reconnect when ready.');
          }
        }, 8000);
        return;
      }

      if (state === 'failed' || state === 'closed') {
        clearRecoveryTimer();
        stopSession('Voice connection ended. Your visible chat remains available; reconnect when ready.');
      }
    };
  }

  function handleDataChannelMessage(rawMessage) {
    let event;
    try { event = JSON.parse(rawMessage); } catch { return; }

    if (event.type === 'error') {
      setStatus(event.error?.message || 'The live tutor returned an error. You can retry or type your question.');
      return;
    }

    if (
      event.type === 'response.output_audio_transcript.delta' ||
      event.type === 'response.output_text.delta'
    ) {
      if (typeof event.delta === 'string') assistantText += event.delta;
      return;
    }

    if (
      event.type === 'response.output_audio_transcript.done' ||
      event.type === 'response.output_text.done'
    ) {
      const completed = event.transcript || event.text || assistantText;
      if (completed) addMessage('assistant', completed);
      assistantText = '';
      return;
    }

    if (event.type === 'response.done') {
      const status = event.response?.status;
      if (status && status !== 'completed' && assistantText.trim()) {
        addMessage('assistant', assistantText.trim() +
          '\n[The response was interrupted. Ask the tutor to continue.]');
        assistantText = '';
      }
      if (status === 'failed') {
        setStatus('The tutor response failed. Please retry or send the question as text.');
      }
      return;
    }

    if (event.type === 'response.cancelled' && assistantText.trim()) {
      addMessage('assistant', assistantText.trim() +
        '\n[The response paused. Ask the tutor to continue.]');
      assistantText = '';
    }
  }

  function preservePartialReply() {
    clearRecoveryTimer();
    if (assistantText.trim()) {
      addMessage('assistant', assistantText.trim() +
        '\n[Connection ended before the reply finished.]');
      assistantText = '';
    }
  }

  return {
    bindConnectionRecovery,
    handleDataChannelMessage,
    preservePartialReply,
    clearRecoveryTimer
  };
}
