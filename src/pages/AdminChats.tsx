import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { ArrowLeft, MessageCircle, Users } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";

type AgentChat = {
  id: string;
  agent_id: string;
  last_message: string | null;
  last_message_at: string;
  created_at: string;
  profiles: {
    full_name: string | null;
    phone: string;
  } | null;
};

const AdminChats = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [agentChats, setAgentChats] = useState<AgentChat[]>([]);
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    const checkAdminAndFetchChats = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        toast({
          variant: "destructive",
          title: "Authentication required",
          description: "Please sign in to access admin chats.",
        });
        navigate("/agent-auth");
        return;
      }

      // Check if user has admin role
      const { data: roles, error } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", session.user.id)
        .eq("role", "admin")
        .maybeSingle();

      if (error || !roles) {
        toast({
          variant: "destructive",
          title: "Access denied",
          description: "You don't have admin permissions.",
        });
        navigate("/");
        return;
      }

      setIsAdmin(true);
      await fetchAgentChats();
    };

    checkAdminAndFetchChats();
  }, [navigate, toast]);

  const fetchAgentChats = async () => {
    try {
      const { data, error } = await supabase
        .from("agent_admin_chats")
        .select("*")
        .order("last_message_at", { ascending: false, nullsFirst: false })
        .order("created_at", { ascending: false });

      if (error) throw error;

      // Fetch profiles for each chat
      const chatsWithProfiles = await Promise.all(
        (data || []).map(async (chat) => {
          const { data: profile } = await supabase
            .from("profiles")
            .select("full_name, phone")
            .eq("id", chat.agent_id)
            .single();

          return {
            ...chat,
            profiles: profile,
          };
        })
      );

      setAgentChats(chatsWithProfiles);
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Error fetching chats",
        description: error.message,
      });
    } finally {
      setLoading(false);
    }
  };

  const handleOpenChat = (chatId: string) => {
    navigate(`/agent-chat?chatId=${chatId}`);
  };

  const formatTime = (dateString: string) => {
    const date = new Date(dateString);
    const now = new Date();
    const diff = now.getTime() - date.getTime();
    const days = Math.floor(diff / (1000 * 60 * 60 * 24));

    if (days === 0) {
      return date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    } else if (days === 1) {
      return 'Yesterday';
    } else if (days < 7) {
      return date.toLocaleDateString('en-US', { weekday: 'short' });
    } else {
      return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    }
  };

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="sticky top-0 bg-background border-b border-border z-40">
        <div className="max-w-6xl mx-auto px-4 py-4 flex items-center gap-4">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => navigate("/agent-auth")}
          >
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div className="flex items-center gap-2">
            <MessageCircle className="h-6 w-6 text-primary" />
            <h1 className="text-2xl font-bold">Admin - Agent Chats</h1>
          </div>
        </div>
      </header>

      {/* Content */}
      <main className="max-w-6xl mx-auto px-4 py-8">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Users className="h-5 w-5" />
                  Agent Conversations
                </CardTitle>
                <CardDescription>
                  Click on any agent to open the chat conversation
                </CardDescription>
              </div>
              <Button
                variant="outline"
                onClick={() => navigate("/admin")}
              >
                Go to Admin Panel
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="text-center py-12">
                <p className="text-muted-foreground">Loading chats...</p>
              </div>
            ) : agentChats.length === 0 ? (
              <div className="text-center py-12">
                <MessageCircle className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
                <p className="text-muted-foreground">No agent chats yet</p>
                <p className="text-sm text-muted-foreground mt-2">
                  Chats will appear here when agents start conversations
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {agentChats.map((chat) => (
                  <div
                    key={chat.id}
                    onClick={() => handleOpenChat(chat.id)}
                    className="flex items-center gap-4 p-4 rounded-lg border border-border hover:bg-muted/50 cursor-pointer transition-colors"
                  >
                    <Avatar className="h-14 w-14 bg-primary">
                      <AvatarFallback className="bg-primary text-primary-foreground font-semibold text-lg">
                        {chat.profiles?.full_name?.charAt(0).toUpperCase() || 'A'}
                      </AvatarFallback>
                    </Avatar>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between mb-1">
                        <div className="flex flex-col gap-0.5">
                          <h3 className="font-bold text-base text-foreground">
                            {chat.profiles?.full_name || 'Agent'}
                          </h3>
                          <p className="text-sm font-medium text-primary">
                            📱 {chat.profiles?.phone || 'No phone'}
                          </p>
                        </div>
                        <span className="text-xs text-muted-foreground">
                          {chat.last_message_at ? formatTime(chat.last_message_at) : formatTime(chat.created_at)}
                        </span>
                      </div>
                      {chat.last_message && (
                        <p className="text-sm text-muted-foreground truncate mt-1">
                          {chat.last_message}
                        </p>
                      )}
                    </div>
                    <MessageCircle className="h-5 w-5 text-muted-foreground flex-shrink-0" />
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </main>
    </div>
  );
};

export default AdminChats;
