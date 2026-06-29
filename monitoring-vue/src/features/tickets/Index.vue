<script setup lang="ts">
import { ref, onMounted, watch, nextTick, computed } from "vue";
import { useAuthStore } from "@stores/auth";
import { useSocket } from "@composables/useSocket";
import { ticketService, type Ticket, type TicketMessage } from "@api";
import PageHeader from "@common/PageHeader.vue";
import EmptyState from "@base/EmptyState.vue";
import moment from "moment";

const authStore = useAuthStore();
const { on, emit, join, leave, isConnected } = useSocket();

const tickets = ref<Ticket[]>([]);
const selectedTicket = ref<Ticket | null>(null);
const ticketMessages = ref<TicketMessage[]>([]);
const currentTicketRoom = ref<string | null>(null);

// Typing indicator state
const typingUser = ref<{ userId: number; name: string } | null>(null);
let localTypingState = false;
let localTypingTimeout: any = null;

const loading = ref(false);
const chatLoading = ref(false);
const sendingMessage = ref(false);
const creatingTicket = ref(false);
const deleteDialog = ref(false);
const deletingTicket = ref(false);

// Filters & search
const search = ref("");
const statusFilter = ref<string | null>(null);
const statusTabs = [
  { label: "All", value: null },
  { label: "Open", value: "open" },
  { label: "In Progress", value: "in_progress" },
  { label: "Resolved", value: "resolved" },
  { label: "Closed", value: "closed" },
];

// Dialog for new ticket
const newTicketDialog = ref(false);
const newTicketSubject = ref("");
const newTicketMessage = ref("");

// Message input
const newMessageText = ref("");
const messageListRef = ref<HTMLElement | null>(null);
const messageInputRef = ref<any>(null);

// Fetch all tickets
const fetchTickets = async () => {
  loading.value = true;
  try {
    const res = await ticketService.getAll({
      status: statusFilter.value || undefined,
    });
    tickets.value = (res as any).data || res;
  } catch (err) {
    console.error("Failed to load tickets", err);
  } finally {
    loading.value = false;
  }
};

// Filtered tickets
const filteredTickets = computed(() => {
  return tickets.value.filter((t) => {
    const term = search.value.toLowerCase();
    const subjectMatch = t.subject ? t.subject.toLowerCase().includes(term) : false;
    const emailMatch = t.user?.email ? t.user.email.toLowerCase().includes(term) : false;
    const nameMatch = t.user?.name ? t.user.name.toLowerCase().includes(term) : false;
    return subjectMatch || emailMatch || nameMatch;
  });
});

// Select a ticket and fetch its messages
const selectTicket = async (ticket: Ticket) => {
  ticket.unseen_count = 0;
  selectedTicket.value = ticket;
  chatLoading.value = true;
  ticketMessages.value = [];
  try {
    const data = await ticketService.getById(ticket.id);
    ticketMessages.value = data.messages || [];
    // Ensure we are synced
    selectedTicket.value.status = data.status;

    // Join the socket room for real-time messages
    await nextTick();
    if (currentTicketRoom.value) {
      leave(currentTicketRoom.value);
    }
    currentTicketRoom.value = `room:ticket:${ticket.id}`;
    join(currentTicketRoom.value);

    // Emit seen state immediately
    emit("ticket.seen", { ticketId: Number(ticket.id) });

    scrollToBottom();
  } catch (err) {
    console.error("Failed to load ticket chat details", err);
  } finally {
    chatLoading.value = false;
  }
};

// Scroll chat list to the bottom
const scrollToBottom = () => {
  nextTick(() => {
    if (messageListRef.value) {
      messageListRef.value.scrollTop = messageListRef.value.scrollHeight;
    }
    setTimeout(() => {
      if (messageListRef.value) {
        messageListRef.value.scrollTop = messageListRef.value.scrollHeight;
      }
    }, 50);
  });
};

// Send reply message
const sendMessage = async () => {
  if (!newMessageText.value.trim() || !selectedTicket.value) return;
  sendingMessage.value = true;
  const msgText = newMessageText.value;
  newMessageText.value = "";

  // Reset local typing indicator
  if (localTypingTimeout) clearTimeout(localTypingTimeout);
  if (localTypingState) {
    localTypingState = false;
    emit("ticket.typing", { ticketId: selectedTicket.value.id, isTyping: false });
  }

  try {
    const newMsg = await ticketService.reply(selectedTicket.value.id, msgText);
    // Push local copy if socket hasn't immediately done it
    if (!ticketMessages.value.some((m) => m.id === newMsg.id)) {
      ticketMessages.value.push(newMsg);
      scrollToBottom();
    }
  } catch (err) {
    console.error("Failed to send message", err);
    newMessageText.value = msgText; // restore
  } finally {
    sendingMessage.value = false;
    nextTick(() => {
      messageInputRef.value?.focus();
    });
  }
};

// Update status (Admin or Owner)
const updateStatus = async (status: string) => {
  if (!selectedTicket.value) return;
  try {
    const updated = await ticketService.updateStatus(selectedTicket.value.id, status);
    selectedTicket.value.status = updated.status;
    const idx = tickets.value.findIndex((t) => t.id === selectedTicket.value!.id);
    if (idx !== -1) {
      tickets.value[idx].status = updated.status;
    }
  } catch (err) {
    console.error("Failed to update status", err);
  }
};

// Delete a ticket (Admin only)
const confirmDelete = () => {
  deleteDialog.value = true;
};

const deleteTicket = async () => {
  if (!selectedTicket.value) return;
  const ticketId = selectedTicket.value.id;
  deletingTicket.value = true;
  try {
    await ticketService.delete(ticketId);
    
    // Check if not already cleared by WebSocket listener
    if (selectedTicket.value && Number(selectedTicket.value.id) === Number(ticketId)) {
      if (currentTicketRoom.value) {
        leave(currentTicketRoom.value);
        currentTicketRoom.value = null;
      }
      selectedTicket.value = null;
      ticketMessages.value = [];
    }
    
    tickets.value = tickets.value.filter((t) => Number(t.id) !== Number(ticketId));
    deleteDialog.value = false;
  } catch (err) {
    console.error("Failed to delete ticket", err);
  } finally {
    deletingTicket.value = false;
  }
};

// Open dialog to create support ticket
const submitNewTicket = async () => {
  if (!newTicketSubject.value.trim() || !newTicketMessage.value.trim()) return;
  creatingTicket.value = true;
  try {
    const ticket = await ticketService.create({
      subject: newTicketSubject.value,
      message: newTicketMessage.value,
    });
    newTicketDialog.value = false;
    newTicketSubject.value = "";
    newTicketMessage.value = "";
    await fetchTickets();
    // Select the newly created ticket
    const match = tickets.value.find((t) => t.id === ticket.id);
    if (match) selectTicket(match);
  } catch (err) {
    console.error("Failed to create ticket", err);
  } finally {
    creatingTicket.value = false;
  }
};

// Listen for new ticket updates globally
onMounted(() => {
  fetchTickets();

  // Listen for overall ticket updates (created/updated outside current view)
  on("ticket.created", (newTicket: Ticket) => {
    if (!tickets.value.some((t) => t.id === newTicket.id)) {
      tickets.value.unshift(newTicket);
    }
  });

  on("ticket.updated", (updatedTicket: Ticket) => {
    const idx = tickets.value.findIndex((t) => t.id === updatedTicket.id);
    if (idx !== -1) {
      tickets.value[idx] = { ...tickets.value[idx], ...updatedTicket };
      if (selectedTicket.value && selectedTicket.value.id === updatedTicket.id) {
        selectedTicket.value.status = updatedTicket.status;
      }
    }
  });

  // Listen for real-time messages on tickets
  on("ticket.message.created", (msg: any) => {
    const tId = msg.ticket_id || msg.ticketId;
    const uId = msg.user_id || msg.userId;

    console.log("[Ticket WS] ticket.message.created received:", {
      msgId: msg.id,
      ticketIdFromMsg: tId,
      typeOfTId: typeof tId,
      selectedTicketId: selectedTicket.value?.id,
      typeOfSelectedId: typeof selectedTicket.value?.id,
      match: selectedTicket.value ? Number(selectedTicket.value.id) === Number(tId) : false,
      alreadyExists: ticketMessages.value.some((m) => m.id === msg.id),
      msgPayload: msg,
    });

    // Move or insert the ticket at the top of the list in real-time
    const ticketIdx = tickets.value.findIndex((t) => Number(t.id) === Number(tId));
    const msgDate = msg.created_at || msg.createdAt;
    if (ticketIdx !== -1) {
      const ticket = { ...tickets.value[ticketIdx] };
      ticket.updated_at = msgDate;
      // Increment unseen count if this is not the currently active ticket and not sent by us
      if ((!selectedTicket.value || Number(selectedTicket.value.id) !== Number(tId)) && Number(uId) !== Number(authStore.user?.id)) {
        ticket.unseen_count = (ticket.unseen_count || 0) + 1;
      }
      tickets.value.splice(ticketIdx, 1);
      tickets.value.unshift(ticket);
    } else {
      // Fetch ticket and add it to the top of the list
      ticketService.getById(tId).then((fullTicket) => {
        if (!tickets.value.some((t) => Number(t.id) === Number(tId))) {
          if (!statusFilter.value || fullTicket.status === statusFilter.value) {
            // Set unseen count to 1 if we're not currently viewing it and not from us
            if ((!selectedTicket.value || Number(selectedTicket.value.id) !== Number(tId)) && Number(uId) !== Number(authStore.user?.id)) {
              fullTicket.unseen_count = 1;
            }
            tickets.value.unshift(fullTicket);
          }
        }
      }).catch((err) => {
        console.error("Failed to fetch ticket for real-time list update", err);
      });
    }

    if (selectedTicket.value && Number(selectedTicket.value.id) === Number(tId)) {
      if (!ticketMessages.value.some((m) => m.id === msg.id)) {
        ticketMessages.value.push(msg);
        scrollToBottom();
      }
      // If the message is from someone else, automatically mark it as seen
      if (Number(uId) !== Number(authStore.user?.id)) {
        emit("ticket.seen", { ticketId: Number(tId) });
      }
    }
  });

  // Listen for ticket status updates
  on("ticket.status.updated", (payload: { ticketId: number; status: any }) => {
    const idx = tickets.value.findIndex((t) => t.id === payload.ticketId);
    if (idx !== -1) {
      tickets.value[idx].status = payload.status;
    }
    if (selectedTicket.value && selectedTicket.value.id === payload.ticketId) {
      selectedTicket.value.status = payload.status;
    }
  });

  // Listen for ticket seen updates
  on("ticket.seen", (payload: { ticketId: number; userId: number; seenAt: string }) => {
    console.log("[Ticket WS] ticket.seen event received:", payload);
    // Clear unseen count locally if we marked it as seen (helps with multi-tab synchronization)
    if (Number(payload.userId) === Number(authStore.user?.id)) {
      const idx = tickets.value.findIndex((t) => Number(t.id) === Number(payload.ticketId));
      if (idx !== -1) {
        tickets.value[idx].unseen_count = 0;
      }
    }
    if (selectedTicket.value && Number(selectedTicket.value.id) === Number(payload.ticketId)) {
      if (Number(payload.userId) !== Number(authStore.user?.id)) {
        console.log("[Ticket WS] Other user marked ticket as seen. Updating local messages.");
        ticketMessages.value.forEach((m) => {
          const mUserId = m.user_id || m.userId;
          if (Number(mUserId) === Number(authStore.user?.id) && !(m.seen_at || m.seenAt)) {
            m.seen_at = payload.seenAt;
            m.seenAt = payload.seenAt;
          }
        });
      }
    }
  });

  // Listen for ticket typing indicator updates
  on("ticket.typing.updated", (payload: { ticketId: number; userId: number; userName: string; isTyping: boolean }) => {
    if (selectedTicket.value && selectedTicket.value.id === payload.ticketId) {
      if (payload.userId !== authStore.user?.id) {
        if (payload.isTyping) {
          typingUser.value = { userId: payload.userId, name: payload.userName };
        } else {
          typingUser.value = null;
        }
      }
    }
  });

  // Listen for ticket deletion (real-time from other admins or broadcast)
  on("ticket.deleted", (payload: any) => {
    console.log("[Ticket WS] ticket.deleted event received:", payload);
    const deletedId = payload?.ticketId || payload?.ticket_id;
    if (!deletedId) return;

    tickets.value = tickets.value.filter((t) => Number(t.id) !== Number(deletedId));
    if (selectedTicket.value && Number(selectedTicket.value.id) === Number(deletedId)) {
      if (currentTicketRoom.value) {
        leave(currentTicketRoom.value);
        currentTicketRoom.value = null;
      }
      selectedTicket.value = null;
      ticketMessages.value = [];
    }
  });
});

watch(statusFilter, () => {
  fetchTickets();
});

// When socket reconnects, re-fetch messages to catch anything missed during disconnection
watch(isConnected, (connected, wasConnected) => {
  if (connected && !wasConnected) {
    // Socket just reconnected — refresh data
    fetchTickets();
    if (selectedTicket.value) {
      // Re-fetch messages for the currently viewed ticket
      ticketService.getById(selectedTicket.value.id).then((data) => {
        ticketMessages.value = data.messages || [];
        scrollToBottom();
      }).catch((err) => {
        console.error("Failed to re-fetch ticket messages on reconnect", err);
      });
    }
  }
});

// Watch newMessageText to trigger typing indicators
watch(newMessageText, (newVal) => {
  if (!selectedTicket.value) return;

  if (newVal.trim() && !localTypingState) {
    localTypingState = true;
    emit("ticket.typing", { ticketId: selectedTicket.value.id, isTyping: true });
  }

  // Clear previous timeout
  if (localTypingTimeout) clearTimeout(localTypingTimeout);

  // Set timeout to reset typing state after 2.5 seconds of inactivity
  localTypingTimeout = setTimeout(() => {
    if (localTypingState) {
      localTypingState = false;
      if (selectedTicket.value) {
        emit("ticket.typing", { ticketId: selectedTicket.value.id, isTyping: false });
      }
    }
  }, 2500);
});

const getStatusColor = (status: string) => {
  switch (status) {
    case "open":
      return "info";
    case "in_progress":
      return "warning";
    case "resolved":
      return "success";
    case "closed":
      return "grey-darken-1";
    default:
      return "grey";
  }
};

const getStatusLabel = (status: string) => {
  switch (status) {
    case "open":
      return "Open";
    case "in_progress":
      return "In Progress";
    case "resolved":
      return "Resolved";
    case "closed":
      return "Closed";
    default:
      return status;
  }
};
</script>

<template>
  <div class="tickets-page">
    <PageHeader
      title="Support Tickets"
      subtitle="Chat with support team in real-time about your queries"
    >
      <template #actions>
        <v-btn
          v-if="!authStore.isAdmin"
          color="primary"
          prepend-icon="mdi-plus"
          rounded="lg"
          elevation="0"
          @click="newTicketDialog = true"
          >Open Ticket</v-btn
        >
      </template>
    </PageHeader>


    <div class="tickets-container mt-4">
      <!-- ── Left Column: Ticket List ────────────────────── -->
      <div class="tickets-sidebar-list">
        <!-- Search bar -->
        <div class="flex-shrink-0 mb-3">
          <v-text-field
            v-model="search"
            prepend-inner-icon="mdi-magnify"
            placeholder="Search tickets..."
            variant="outlined"
            density="compact"
            rounded="lg"
            hide-details
          />
        </div>

        <!-- Status filter select -->
        <div class="flex-shrink-0 mb-3">
          <v-select
            v-model="statusFilter"
            label="Filter by Status"
            :items="statusTabs"
            item-title="label"
            item-value="value"
            density="compact"
            variant="outlined"
            rounded="lg"
            hide-details
            clearable
          />
        </div>


        <!-- Skeleton Loading -->
        <v-skeleton-loader
          v-if="loading"
          type="list-item-three-line@4"
          class="rounded-xl"
        />

        <!-- Empty State -->
        <div v-else-if="filteredTickets.length === 0" class="empty-tickets">
          <EmptyState
            title="No Tickets Found"
            subtitle="Submit a support ticket to start a discussion."
            icon="mdi-chat-question-outline"
          />
        </div>

        <!-- Scrollable Ticket List -->
        <div v-else class="scrollable-list">
          <div
            v-for="ticket in filteredTickets"
            :key="ticket.id"
            class="ticket-list-item"
            :class="{ 'ticket-list-item--active': selectedTicket?.id === ticket.id }"
            @click="selectTicket(ticket)"
          >
            <div class="d-flex justify-space-between align-center mb-1">
              <span class="ticket-id font-weight-bold">#{{ ticket.id }}</span>
              <div class="d-flex align-center gap-2">
                <v-badge
                  v-if="ticket.unseen_count"
                  color="error"
                  :content="ticket.unseen_count"
                  inline
                  class="mr-1"
                />
                <v-chip
                  :color="getStatusColor(ticket.status)"
                  size="x-small"
                  variant="flat"
                  class="text-uppercase font-weight-bold"
                >
                  {{ getStatusLabel(ticket.status) }}
                </v-chip>
              </div>
            </div>
            <div class="ticket-subject">{{ ticket.subject }}</div>
            <div class="ticket-meta mt-2 d-flex justify-space-between align-center">
              <span class="ticket-time">
                {{ moment(ticket.updated_at || ticket.created_at).fromNow() }}
              </span>
              <span v-if="authStore.isAdmin && ticket.user" class="ticket-user">
                by {{ ticket.user.name || ticket.user.email }}
              </span>
            </div>
          </div>
        </div>
      </div>

      <!-- ── Right Column: Chat window ────────────────────── -->
      <div class="chat-window-pane">
        <div v-if="!selectedTicket" class="chat-empty-state">
          <v-icon size="48" color="medium-emphasis" class="mb-2">mdi-forum-outline</v-icon>
          <div class="font-weight-bold text-h6 text-medium-emphasis">No Ticket Selected</div>
          <div class="text-caption text-medium-emphasis">Select a support ticket from the sidebar to view the discussion.</div>
        </div>

        <div v-else class="chat-chatbox">
          <!-- Chat box Header -->
          <div class="chat-chatbox-header d-flex align-center justify-space-between">
            <div>
              <div class="d-flex align-center gap-2">
                <span class="text-h6 font-weight-bold mr-2">#{{ selectedTicket.subject }}</span>
                <v-chip
                  :color="getStatusColor(selectedTicket.status)"
                  size="small"
                  variant="flat"
                  class="text-uppercase font-weight-bold"
                >
                  {{ getStatusLabel(selectedTicket.status) }}
                </v-chip>
              </div>
              <div class="text-caption text-medium-emphasis mt-1">
                Started {{ moment(selectedTicket.created_at).format("LLL") }}
                <span v-if="selectedTicket.user">
                  • Submitter: {{ selectedTicket.user.name || selectedTicket.user.email }}
                </span>
              </div>
            </div>

            <!-- Admin Action dropdown to change status -->
            <div v-if="authStore.isAdmin" class="d-flex align-center">
              <v-menu offset="6">
                <template v-slot:activator="{ props }">
                  <v-btn
                    v-bind="props"
                    variant="outlined"
                    size="small"
                    rounded="lg"
                    append-icon="mdi-chevron-down"
                    class="text-none font-weight-bold text-body-2"
                  >
                    Change Status
                  </v-btn>
                </template>
                <v-list density="compact" class="rounded-lg">
                  <v-list-item @click="updateStatus('open')">
                    <v-list-item-title class="font-weight-bold text-info">Open</v-list-item-title>
                  </v-list-item>
                  <v-list-item @click="updateStatus('in_progress')">
                    <v-list-item-title class="font-weight-bold text-warning">In Progress</v-list-item-title>
                  </v-list-item>
                  <v-list-item @click="updateStatus('resolved')">
                    <v-list-item-title class="font-weight-bold text-success">Resolved</v-list-item-title>
                  </v-list-item>
                  <v-list-item @click="updateStatus('closed')">
                    <v-list-item-title class="font-weight-bold text-grey-darken-1">Closed</v-list-item-title>
                  </v-list-item>
                </v-list>
              </v-menu>
              <v-btn
                variant="outlined"
                size="small"
                rounded="lg"
                color="error"
                icon="mdi-delete-outline"
                class="ml-2"
                @click="confirmDelete"
              />
            </div>
          </div>

          <!-- Chat messages stream -->
          <div ref="messageListRef" class="chat-chatbox-messages">
            <div v-if="chatLoading" class="d-flex align-center justify-center fill-height">
              <v-progress-circular indeterminate color="primary" />
            </div>

            <div v-else class="messages-feed-wrapper">
              <div
                v-for="msg in ticketMessages"
                :key="msg.id"
                class="message-bubble-row"
                :class="{ 'message-bubble-row--self': (msg.user_id || msg.userId) === authStore.user?.id }"
              >
                <!-- Avatar column (for incoming messages only) -->
                <div v-if="(msg.user_id || msg.userId) !== authStore.user?.id" class="message-sender-avatar">
                  {{ msg.user?.name?.charAt(0).toUpperCase() || msg.user?.email.charAt(0).toUpperCase() || "S" }}
                </div>

                <div class="message-bubble-container">
                  <div v-if="(msg.user_id || msg.userId) !== authStore.user?.id" class="message-author-name">
                    {{ msg.user?.name || msg.user?.email || "Support" }}
                  </div>
                  <div class="message-bubble">
                    {{ msg.message }}
                  </div>
                  <span class="message-timestamp d-flex align-center">
                    {{ moment(msg.created_at).format("LT") }}
                    <v-icon
                      v-if="(msg.user_id || msg.userId) === authStore.user?.id"
                      :color="(msg.seen_at || msg.seenAt) ? 'info' : 'grey-lighten-1'"
                      size="14"
                      class="ml-1"
                    >
                      {{ (msg.seen_at || msg.seenAt) ? 'mdi-eye-outline' : 'mdi-check' }}
                    </v-icon>
                  </span>
                </div>
              </div>

            </div>
          </div>

          <!-- Chat composer -->
          <div class="chat-chatbox-composer">
            <!-- Typing indicator -->
            <div v-if="typingUser" class="typing-indicator-row d-flex align-center mb-2 px-2">
              <div class="typing-dots mr-2">
                <span class="dot"></span>
                <span class="dot"></span>
                <span class="dot"></span>
              </div>
              <span class="text-caption text-medium-emphasis font-italic">
                {{ typingUser.name }} is writing...
              </span>
            </div>

            <v-text-field
              ref="messageInputRef"
              v-model="newMessageText"
              placeholder="Type your message..."
              variant="outlined"
              density="comfortable"
              rounded="xl"
              hide-details
              :disabled="sendingMessage || selectedTicket.status === 'closed'"
              @keydown.enter="sendMessage"
            >
              <template #append-inner>
                <v-btn
                  icon="mdi-send"
                  variant="text"
                  color="primary"
                  size="small"
                  :disabled="!newMessageText.trim() || sendingMessage || selectedTicket.status === 'closed'"
                  @click="sendMessage"
                />
              </template>
            </v-text-field>
            <div v-if="selectedTicket.status === 'closed'" class="text-caption text-error text-center mt-2 font-weight-bold">
              This ticket is closed. Re-open it by changing the status to send messages.
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- ─── Modal Dialog: Create Support Ticket ─────────── -->
    <v-dialog v-model="newTicketDialog" max-width="550" class="rounded-xl">
      <v-card class="rounded-xl pa-4">
        <v-card-title class="font-weight-bold text-h5">Open Support Ticket</v-card-title>
        <v-card-subtitle class="text-body-2 mb-4">
          Submit your question or report a problem. Our support team will respond shortly.
        </v-card-subtitle>

        <v-card-text class="pa-0">
          <v-form ref="newTicketForm" @submit.prevent="submitNewTicket">
            <v-text-field
              v-model="newTicketSubject"
              label="Subject"
              placeholder="Brief summary of your request"
              variant="outlined"
              density="comfortable"
              rounded="lg"
              class="mb-3"
              required
            />
            <v-textarea
              v-model="newTicketMessage"
              label="Description / Initial Message"
              placeholder="Provide as much details as possible..."
              variant="outlined"
              density="comfortable"
              rounded="lg"
              rows="5"
              required
            />
          </v-form>
        </v-card-text>

        <v-card-actions class="d-flex justify-end gap-2 pa-0 mt-4">
          <v-btn
            variant="text"
            rounded="lg"
            class="text-none font-weight-bold"
            @click="newTicketDialog = false"
            >Cancel</v-btn
          >
          <v-btn
            color="primary"
            variant="flat"
            rounded="lg"
            class="text-none font-weight-bold"
            :loading="creatingTicket"
            :disabled="!newTicketSubject.trim() || !newTicketMessage.trim()"
            @click="submitNewTicket"
            >Submit Ticket</v-btn
          >
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- ─── Modal Dialog: Confirm Delete Ticket ─────────── -->
    <v-dialog v-model="deleteDialog" max-width="440" class="rounded-xl">
      <v-card class="rounded-xl pa-4">
        <v-card-title class="font-weight-bold text-h6 d-flex align-center">
          <v-icon color="error" class="mr-2">mdi-alert-circle-outline</v-icon>
          Delete Ticket
        </v-card-title>
        <v-card-text class="text-body-2">
          Are you sure you want to delete ticket
          <strong>#{{ selectedTicket?.id }} — {{ selectedTicket?.subject }}</strong>?
          <br />This will permanently remove the ticket and all its messages. This action cannot be undone.
        </v-card-text>
        <v-card-actions class="d-flex justify-end gap-2 pa-0 mt-2">
          <v-btn
            variant="text"
            rounded="lg"
            class="text-none font-weight-bold"
            @click="deleteDialog = false"
          >Cancel</v-btn>
          <v-btn
            color="error"
            variant="flat"
            rounded="lg"
            class="text-none font-weight-bold"
            :loading="deletingTicket"
            @click="deleteTicket"
          >Delete</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<style scoped>
.tickets-page {
  display: flex;
  flex-direction: column;
  height: calc(100vh - 90px);
}

.tickets-container {
  display: flex;
  flex: 1;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.08);
  border-radius: 16px;
  background: rgb(var(--v-theme-surface));
  overflow: hidden;
  min-height: 0; /* Important for scroll sizing */
}

/* Sidebar List */
.tickets-sidebar-list {
  width: 320px;
  border-right: 1px solid rgba(var(--v-theme-on-surface), 0.08);
  display: flex;
  flex-direction: column;
  padding: 16px;
  background: rgba(var(--v-theme-on-surface), 0.01);
  min-height: 0;
}

.scrollable-list {
  flex: 1;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-right: 2px;
}

.ticket-list-item {
  padding: 12px 14px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.06);
  border-radius: 12px;
  cursor: pointer;
  background: rgb(var(--v-theme-surface));
  transition: all 0.15s ease;
}

.ticket-list-item:hover {
  border-color: rgba(var(--v-theme-primary), 0.2);
  background: rgba(var(--v-theme-primary), 0.02);
}

.ticket-list-item--active {
  border-color: rgb(var(--v-theme-primary)) !important;
  background: rgba(var(--v-theme-primary), 0.05) !important;
}

.ticket-id {
  font-size: 0.75rem;
  color: rgba(var(--v-theme-on-surface), 0.4);
}

.ticket-subject {
  font-size: 0.875rem;
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.9);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.ticket-meta {
  font-size: 0.7rem;
  color: rgba(var(--v-theme-on-surface), 0.4);
}

.empty-tickets {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
}

/* Chat Pane */
.chat-window-pane {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
  background: rgb(var(--v-theme-surface));
}

.chat-empty-state {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 32px;
  text-align: center;
}

.chat-chatbox {
  display: flex;
  flex-direction: column;
  height: 100%;
}

.chat-chatbox-header {
  padding: 16px 20px;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.08);
  background: rgba(var(--v-theme-on-surface), 0.015);
}

.chat-chatbox-messages {
  flex: 1;
  overflow-y: auto;
  padding: 20px;
  background: rgba(var(--v-theme-on-surface), 0.005);
}

.messages-feed-wrapper {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

/* Chat Bubbles layout */
.message-bubble-row {
  display: flex;
  align-items: flex-end;
  gap: 8px;
  max-width: 75%;
}

.message-bubble-row--self {
  margin-left: auto;
  flex-direction: row-reverse;
}

.message-sender-avatar {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background: rgba(var(--v-theme-primary), 0.15);
  color: rgb(var(--v-theme-primary));
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 0.75rem;
  font-weight: bold;
  flex-shrink: 0;
}

.message-bubble-container {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.message-author-name {
  font-size: 0.7rem;
  color: rgba(var(--v-theme-on-surface), 0.4);
  margin-left: 4px;
}

.message-bubble {
  padding: 10px 14px;
  border-radius: 16px 16px 16px 4px;
  background: rgba(var(--v-theme-on-surface), 0.04);
  color: rgba(var(--v-theme-on-surface), 0.85);
  font-size: 0.875rem;
  line-height: 1.4;
  word-break: break-word;
}

.message-bubble-row--self .message-bubble {
  border-radius: 16px 16px 4px 16px;
  background: rgb(var(--v-theme-primary));
  color: #ffffff;
}

.message-timestamp {
  font-size: 0.65rem;
  color: rgba(var(--v-theme-on-surface), 0.35);
  align-self: flex-start;
  margin-left: 6px;
  margin-top: 2px;
}

.message-bubble-row--self .message-timestamp {
  align-self: flex-end;
  margin-right: 6px;
  margin-left: 0;
}

.chat-chatbox-composer {
  padding: 16px 20px;
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.08);
}

.gap-2 {
  gap: 8px;
}

@media (max-width: 960px) {
  .tickets-sidebar-list {
    width: 240px;
  }
}

.typing-dots {
  display: flex;
  gap: 4px;
}
.typing-dots .dot {
  width: 6px;
  height: 6px;
  background-color: rgba(var(--v-theme-on-surface), 0.4);
  border-radius: 50%;
  animation: bounce 1.4s infinite ease-in-out both;
}
.typing-dots .dot:nth-child(1) {
  animation-delay: -0.32s;
}
.typing-dots .dot:nth-child(2) {
  animation-delay: -0.16s;
}

@keyframes bounce {
  0%, 80%, 100% {
    transform: scale(0);
  }
  40% {
    transform: scale(1);
  }
}
</style>

