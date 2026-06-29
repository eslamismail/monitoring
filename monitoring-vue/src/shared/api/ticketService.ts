import axios from "@utils/axios";
import type { UnifiedResponse } from "@types";

export interface TicketMessage {
  id: number;
  ticketId: number;
  ticket_id?: number;
  userId: number;
  user_id?: number;
  message: string;
  seen_at: string | null;
  seenAt?: string | null;
  created_at: string;
  updated_at: string | null;
  user?: {
    id: number;
    name: string | null;
    email: string;
  };
}

export interface Ticket {
  id: number;
  userId: number;
  subject: string;
  status: 'open' | 'in_progress' | 'resolved' | 'closed';
  created_at: string;
  updated_at: string | null;
  user?: {
    id: number;
    name: string | null;
    email: string;
  };
  messages?: TicketMessage[];
  unseen_count?: number;
}

export const ticketService = {
  async getAll(params?: any): Promise<UnifiedResponse<Ticket[]>> {
    return axios.get("/tickets", { params });
  },

  async getById(id: string | number): Promise<Ticket> {
    const { data } = await axios.get(`/tickets/${id}`);
    return data;
  },

  async create(ticket: { subject: string; message: string }): Promise<Ticket> {
    const { data } = await axios.post("/tickets", ticket);
    return data;
  },

  async reply(id: string | number, message: string): Promise<TicketMessage> {
    const { data } = await axios.post(`/tickets/${id}/messages`, { message });
    return data;
  },

  async updateStatus(id: string | number, status: string): Promise<Ticket> {
    const { data } = await axios.put(`/tickets/${id}/status`, { status });
    return data;
  },

  async delete(id: string | number): Promise<void> {
    await axios.delete(`/tickets/${id}`);
  },
};
