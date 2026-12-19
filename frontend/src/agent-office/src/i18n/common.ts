import type { Messages } from './index.ts';

/** Shared keys: agent states (used by the 3D scene, sidebar and panels). */
export const commonMessages: Messages = {
  en: {
    'state.available': 'Available',
    'state.working': 'Working',
    'state.waiting': 'Waiting',
    'state.done': 'Done',
    'state.error': 'Error',
    'state.disconnected': 'Disconnected',
    'state.unknown': 'Unknown',
    'demo.badge': 'DEMO MODE — SIMULATED DATA',
    'brand.name': 'Agent Office 3D',
    'brand.slogan': 'Your AI agents. Your virtual office.',
  },
  'pt-BR': {
    'state.available': 'Disponível',
    'state.working': 'Trabalhando',
    'state.waiting': 'Aguardando',
    'state.done': 'Finalizado',
    'state.error': 'Erro',
    'state.disconnected': 'Desconectado',
    'state.unknown': 'Desconhecido',
    'demo.badge': 'MODO DEMONSTRAÇÃO — DADOS SIMULADOS',
    'brand.name': 'Agent Office 3D',
    'brand.slogan': 'Your AI agents. Your virtual office.',
  },
};
