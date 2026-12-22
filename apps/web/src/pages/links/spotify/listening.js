// listening.js — what Discord's presence says is playing on Spotify.
//
// Presence arrives over a socket the moment a track starts, changes or stops,
// and costs no request. The Discord card reports it here and the Spotify card
// asks for the details then, instead of asking every few seconds in case.
let track = null; // a track id, '' for silence, null while nobody has said
const listeners = new Set();

export function reportListening(id) {
  if (id === track) return;
  const known = track !== null;
  track = id;
  if (known) listeners.forEach((listener) => listener());
}

export function onListeningChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
