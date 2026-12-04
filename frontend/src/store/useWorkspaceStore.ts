import { create } from 'zustand'
import type { LeadCard, ResearchContract } from '../lib/types'

type WorkspaceState = {
  selectedLead: LeadCard | null
  result: ResearchContract | null
  setSelectedLead: (lead: LeadCard | null) => void
  setResult: (result: ResearchContract | null) => void
  updateLead: (lead: LeadCard) => void
  reset: () => void
}

export const useWorkspaceStore = create<WorkspaceState>((set) => ({
  selectedLead: null,
  result: null,
  setSelectedLead: (selectedLead) => set({ selectedLead }),
  setResult: (result) => set({ result, selectedLead: result?.leads[0] ?? null }),
  updateLead: (lead) => set(({ selectedLead, result }) => ({
    selectedLead: selectedLead?.lead_key === lead.lead_key ? lead : selectedLead,
    result: result && {
      ...result,
      leads: result.leads.map((item) => item.lead_key === lead.lead_key ? lead : item),
    },
  })),
  reset: () => set({ selectedLead: null, result: null }),
}))
