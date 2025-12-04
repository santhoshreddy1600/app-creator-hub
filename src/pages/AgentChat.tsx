import { useState, useEffect, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Send, ArrowLeft } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";

type Message = {
  id: string;
  sender_id: string;
  message: string;
  created_at: string;
  is_read: boolean;
};

const AgentChat = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const adminChatId = searchParams.get("chatId");
  const { toast } = useToast();
  const [messages, setMessages] = useState<Message[]>([]);
  const [newMessage, setNewMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [chatId, setChatId] = useState<string | null>(null);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [chatAgentName, setChatAgentName] = useState("Admin");
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let channel: any = null;

    const init = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        navigate("/agent-auth");
        return;
      }

      setCurrentUserId(session.user.id);

      // Check if admin is viewing a specific chat
      if (adminChatId) {
        const { data: adminRole } = await supabase
          .from("user_roles")
          .select("role")
          .eq("user_id", session.user.id)
          .eq("role", "admin")
          .maybeSingle();

        if (adminRole) {
          setIsAdmin(true);
          setChatId(adminChatId);
          
          // Get agent name
          const { data: chatData } = await supabase
            .from("agent_admin_chats")
            .select("agent_id")
            .eq("id", adminChatId)
            .single();

          if (chatData) {
            const { data: profile } = await supabase
              .from("profiles")
              .select("full_name")
              .eq("id", chatData.agent_id)
              .single();

            if (profile?.full_name) {
              setChatAgentName(profile.full_name);
            }
          }

          await fetchMessages(adminChatId);
          channel = setupRealtimeSubscription(adminChatId);
          setLoading(false);
          return;
        }
      }

      // Check if user has agent role
      const { data: roles } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", session.user.id)
        .eq("role", "agent")
        .maybeSingle();

      if (!roles) {
        toast({
          variant: "destructive",
          title: "Access denied",
          description: "You don't have agent permissions.",
        });
        navigate("/");
        return;
      }

      channel = await initializeChat(session.user.id);
    };

    init();

    return () => {
      if (channel) {
        supabase.removeChannel(channel);
      }
    };
  }, [navigate, toast, adminChatId]);

  const initializeChat = async (userId: string) => {
    let channel: any = null;
    try {
      // Check if chat exists
      const { data: existingChat, error: chatError } = await supabase
        .from("agent_admin_chats")
        .select("id")
        .eq("agent_id", userId)
        .maybeSingle();

      if (chatError) throw chatError;

      let currentChatId: string;

      if (!existingChat) {
        // Create new chat
        const { data: newChat, error: createError } = await supabase
          .from("agent_admin_chats")
          .insert({
            agent_id: userId,
          })
          .select()
          .single();

        if (createError) throw createError;
        currentChatId = newChat.id;
      } else {
        currentChatId = existingChat.id;
      }

      setChatId(currentChatId);
      await fetchMessages(currentChatId);
      channel = setupRealtimeSubscription(currentChatId);
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Error initializing chat",
        description: error.message,
      });
    } finally {
      setLoading(false);
    }

    return channel;
  };

  const fetchMessages = async (chatId: string) => {
    try {
      const { data, error } = await supabase
        .from("agent_admin_messages")
        .select("*")
        .eq("chat_id", chatId)
        .order("created_at", { ascending: true });

      if (error) throw error;
      setMessages(data || []);
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Error fetching messages",
        description: error.message,
      });
    }
  };

  const setupRealtimeSubscription = (chatId: string) => {
    const channel = supabase
      .channel(`agent_admin_messages_${chatId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'agent_admin_messages',
          filter: `chat_id=eq.${chatId}`,
        },
        (payload) => {
          setMessages((prev) => [...prev, payload.new as Message]);
          // Scroll to bottom when new message arrives
          setTimeout(() => {
            messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
          }, 100);
        }
      )
      .subscribe();

    return channel;
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMessage.trim() || !chatId || !currentUserId) return;

    setSending(true);
    try {
      const { error } = await supabase
        .from("agent_admin_messages")
        .insert({
          chat_id: chatId,
          sender_id: currentUserId,
          message: newMessage.trim(),
        });

      if (error) throw error;

      // Update last message in chat
      await supabase
        .from("agent_admin_chats")
        .update({
          last_message: newMessage.trim(),
          last_message_at: new Date().toISOString(),
        })
        .eq("id", chatId);

      setNewMessage("");
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Error sending message",
        description: error.message,
      });
    } finally {
      setSending(false);
    }
  };

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const formatTime = (dateString: string) => {
    const date = new Date(dateString);
    return date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
  };

  return (
    <div className="min-h-screen bg-[#0a0f0d] flex flex-col">
      {/* WhatsApp-style Header */}
      <header className="bg-[#1f2c24] text-white px-4 py-3 flex items-center gap-3 sticky top-0 z-10 shadow-lg">
        <Button
          variant="ghost"
          size="icon"
          onClick={() => navigate(isAdmin ? "/admin-chats" : "/agent-home")}
          className="text-white hover:bg-white/10"
        >
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <Avatar className="h-10 w-10 bg-[#25d366]">
          <AvatarFallback className="bg-[#25d366] text-white font-semibold">
            {chatAgentName.charAt(0).toUpperCase()}
          </AvatarFallback>
        </Avatar>
        <div>
          <h1 className="text-lg font-semibold">{chatAgentName}</h1>
          <p className="text-xs text-green-400">Online</p>
        </div>
      </header>

      {/* Messages Area */}
      <main className="flex-1 p-4 space-y-3 overflow-y-auto">
        {loading ? (
          <div className="flex items-center justify-center h-full">
            <p className="text-gray-400">Loading messages...</p>
          </div>
        ) : messages.length === 0 ? (
          <div className="flex items-center justify-center h-full">
            <div className="text-center text-gray-400">
              <p>No messages yet</p>
              <p className="text-sm mt-2">
                {isAdmin ? "Start chatting with the agent" : "Start the conversation with admin"}
              </p>
            </div>
          </div>
        ) : (
          messages.map((msg) => {
            const isSender = msg.sender_id === currentUserId;
            return (
              <div
                key={msg.id}
                className={`flex ${isSender ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[75%] rounded-lg px-3 py-2 ${
                    isSender
                      ? 'bg-[#005c4b] text-white'
                      : 'bg-[#1f2c24] text-white'
                  }`}
                >
                  <p className="text-sm break-words">{msg.message}</p>
                  <div className="flex justify-end mt-1">
                    <span className="text-[10px] opacity-70">
                      {formatTime(msg.created_at)}
                    </span>
                  </div>
                </div>
              </div>
            );
          })
        )}
        <div ref={messagesEndRef} />
      </main>

      {/* Input Area */}
      <footer className="bg-[#1f2c24] p-3">
        <form onSubmit={handleSendMessage} className="flex gap-2">
          <Input
            value={newMessage}
            onChange={(e) => setNewMessage(e.target.value)}
            placeholder="Type a message..."
            className="flex-1 bg-[#2a3942] border-none text-white placeholder:text-gray-400"
            disabled={sending}
          />
          <Button
            type="submit"
            size="icon"
            disabled={sending || !newMessage.trim()}
            className="bg-[#25d366] hover:bg-[#20bd5a] text-white"
          >
            <Send className="h-5 w-5" />
          </Button>
        </form>
      </footer>
    </div>
  );
};

export default AgentChat;
