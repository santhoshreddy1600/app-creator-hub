import { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { MapPin, IndianRupee, MessageCircle, Send, LogOut, X, Calendar, ChevronLeft, ChevronRight } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";

type SitePost = {
  id: string;
  title: string;
  location: string;
  price: string;
  description: string;
  deadline: string | null;
  images: string[] | null;
  created_at: string;
};

type Message = {
  id: string;
  sender_id: string;
  message: string;
  created_at: string;
  is_read: boolean;
};

const AgentHome = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [sitePosts, setSitePosts] = useState<SitePost[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [agentName, setAgentName] = useState("");
  const [selectedPost, setSelectedPost] = useState<SitePost | null>(null);
  const [currentImageIndex, setCurrentImageIndex] = useState(0);
  
  // Chat state
  const [chatOpen, setChatOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [newMessage, setNewMessage] = useState("");
  const [chatId, setChatId] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [chatLoading, setChatLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const checkAccessAndLoad = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        toast({
          variant: "destructive",
          title: "Authentication required",
          description: "Please sign in to access agent portal.",
        });
        navigate("/agent-auth");
        return;
      }

      setCurrentUserId(session.user.id);

      // Check if user has agent role
      const { data: roles, error } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", session.user.id)
        .eq("role", "agent")
        .maybeSingle();

      if (error || !roles) {
        toast({
          variant: "destructive",
          title: "Access denied",
          description: "You don't have agent permissions.",
        });
        navigate("/");
        return;
      }

      // Get agent profile
      const { data: profile } = await supabase
        .from("profiles")
        .select("full_name")
        .eq("id", session.user.id)
        .single();

      if (profile?.full_name) {
        setAgentName(profile.full_name);
      }

      fetchSitePosts();
    };

    checkAccessAndLoad();
  }, [navigate, toast]);

  const fetchSitePosts = async () => {
    try {
      const { data, error } = await supabase
        .from("site_posts")
        .select("*")
        .order("created_at", { ascending: false });

      if (error) throw error;
      setSitePosts(data || []);
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Error fetching posts",
        description: error.message,
      });
    } finally {
      setLoading(false);
    }
  };

  // Chat functionality
  useEffect(() => {
    let channel: any = null;

    if (chatOpen && currentUserId) {
      const initChat = async () => {
        setChatLoading(true);
        try {
          // Check if chat exists
          const { data: existingChat } = await supabase
            .from("agent_admin_chats")
            .select("id")
            .eq("agent_id", currentUserId)
            .maybeSingle();

          let currentChatId: string;

          if (!existingChat) {
            // Create new chat
            const { data: newChat, error: createError } = await supabase
              .from("agent_admin_chats")
              .insert({ agent_id: currentUserId })
              .select()
              .single();

            if (createError) throw createError;
            currentChatId = newChat.id;
          } else {
            currentChatId = existingChat.id;
          }

          setChatId(currentChatId);

          // Fetch messages
          const { data: msgs, error: msgError } = await supabase
            .from("agent_admin_messages")
            .select("*")
            .eq("chat_id", currentChatId)
            .order("created_at", { ascending: true });

          if (msgError) throw msgError;
          setMessages(msgs || []);

          // Setup realtime subscription
          channel = supabase
            .channel(`agent_chat_${currentChatId}`)
            .on(
              'postgres_changes',
              {
                event: 'INSERT',
                schema: 'public',
                table: 'agent_admin_messages',
                filter: `chat_id=eq.${currentChatId}`,
              },
              (payload) => {
                setMessages((prev) => [...prev, payload.new as Message]);
              }
            )
            .subscribe();
        } catch (error: any) {
          toast({
            variant: "destructive",
            title: "Error loading chat",
            description: error.message,
          });
        } finally {
          setChatLoading(false);
        }
      };

      initChat();
    }

    return () => {
      if (channel) {
        supabase.removeChannel(channel);
      }
    };
  }, [chatOpen, currentUserId, toast]);

  useEffect(() => {
    if (chatOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, chatOpen]);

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

  const handleLogout = async () => {
    await supabase.auth.signOut();
    navigate("/agent-auth");
  };

  const formatTime = (dateString: string) => {
    const date = new Date(dateString);
    return date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
  };

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  };

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="sticky top-0 bg-background/95 backdrop-blur-sm border-b border-border z-40">
        <div className="max-w-6xl mx-auto px-4 py-4 flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">Agent Portal</h1>
            <p className="text-sm text-muted-foreground">Welcome, {agentName || "Agent"}</p>
          </div>
          <Button variant="outline" size="sm" onClick={handleLogout} className="gap-2">
            <LogOut className="h-4 w-4" />
            Logout
          </Button>
        </div>
      </header>

      {/* Content */}
      <main className="max-w-6xl mx-auto px-4 py-8">
        <div className="mb-6">
          <h2 className="text-xl font-semibold mb-2">Available Sites</h2>
          <p className="text-muted-foreground">Browse available properties and contact admin for more details</p>
        </div>

        {loading ? (
          <div className="text-center py-12">
            <p className="text-muted-foreground">Loading sites...</p>
          </div>
        ) : sitePosts.length === 0 ? (
          <div className="text-center py-12">
            <MapPin className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
            <p className="text-muted-foreground">No sites available at the moment</p>
            <p className="text-sm text-muted-foreground mt-2">Check back later for new listings</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {sitePosts.map((post) => (
              <Card 
                key={post.id} 
                className="overflow-hidden hover:shadow-lg transition-shadow cursor-pointer"
                onClick={() => {
                  setSelectedPost(post);
                  setCurrentImageIndex(0);
                }}
              >
                {/* Thumbnail Image */}
                {post.images && post.images.length > 0 && (
                  <div className="aspect-video w-full overflow-hidden">
                    <img
                      src={post.images[0]}
                      alt={post.title}
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}
                <CardHeader className="pb-3">
                  <CardTitle className="text-lg line-clamp-2">{post.title}</CardTitle>
                  <CardDescription className="flex items-center gap-1">
                    <MapPin className="h-4 w-4" />
                    {post.location}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex items-center gap-1 text-xl font-bold text-primary">
                    <IndianRupee className="h-5 w-5" />
                    {post.price}
                  </div>
                  {post.deadline && (
                    <div className="flex items-center gap-1 text-sm text-orange-600">
                      <Calendar className="h-4 w-4" />
                      Deadline: {new Date(post.deadline).toLocaleDateString()}
                    </div>
                  )}
                  <p className="text-sm text-muted-foreground line-clamp-2">{post.description}</p>
                  <p className="text-xs text-muted-foreground">Tap to view details</p>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </main>

      {/* Site Detail Dialog */}
      <Dialog open={!!selectedPost} onOpenChange={(open) => !open && setSelectedPost(null)}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-xl">{selectedPost?.title}</DialogTitle>
          </DialogHeader>
          {selectedPost && (
            <div className="space-y-4">
              {/* Image Gallery */}
              {selectedPost.images && selectedPost.images.length > 0 && (
                <div className="relative">
                  <div className="aspect-video w-full overflow-hidden rounded-lg">
                    <img
                      src={selectedPost.images[currentImageIndex]}
                      alt={`${selectedPost.title} - Image ${currentImageIndex + 1}`}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  {selectedPost.images.length > 1 && (
                    <>
                      <Button
                        variant="secondary"
                        size="icon"
                        className="absolute left-2 top-1/2 -translate-y-1/2 h-8 w-8 rounded-full opacity-80"
                        onClick={() => setCurrentImageIndex(prev => 
                          prev === 0 ? selectedPost.images!.length - 1 : prev - 1
                        )}
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="secondary"
                        size="icon"
                        className="absolute right-2 top-1/2 -translate-y-1/2 h-8 w-8 rounded-full opacity-80"
                        onClick={() => setCurrentImageIndex(prev => 
                          prev === selectedPost.images!.length - 1 ? 0 : prev + 1
                        )}
                      >
                        <ChevronRight className="h-4 w-4" />
                      </Button>
                      <div className="absolute bottom-2 left-1/2 -translate-x-1/2 flex gap-1">
                        {selectedPost.images.map((_, idx) => (
                          <button
                            key={idx}
                            onClick={() => setCurrentImageIndex(idx)}
                            className={`h-2 w-2 rounded-full transition-colors ${
                              idx === currentImageIndex ? 'bg-white' : 'bg-white/50'
                            }`}
                          />
                        ))}
                      </div>
                    </>
                  )}
                </div>
              )}
              
              <div className="flex items-center gap-2 text-muted-foreground">
                <MapPin className="h-5 w-5" />
                <span>{selectedPost.location}</span>
              </div>
              <div className="flex items-center gap-2 text-2xl font-bold text-primary">
                <IndianRupee className="h-6 w-6" />
                <span>{selectedPost.price}</span>
              </div>
              {selectedPost.deadline && (
                <div className="flex items-center gap-2 text-orange-600 font-medium">
                  <Calendar className="h-5 w-5" />
                  <span>Deadline: {new Date(selectedPost.deadline).toLocaleDateString()}</span>
                </div>
              )}
              <div>
                <h4 className="font-semibold mb-2">Description</h4>
                <p className="text-muted-foreground whitespace-pre-wrap">{selectedPost.description}</p>
              </div>
              <p className="text-xs text-muted-foreground">
                Posted on {formatDate(selectedPost.created_at)}
              </p>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Floating Chat Button */}
      <Sheet open={chatOpen} onOpenChange={setChatOpen}>
        <SheetTrigger asChild>
          <Button
            size="lg"
            className="fixed bottom-6 right-6 rounded-full h-14 w-14 shadow-lg bg-[#25d366] hover:bg-[#20bd5a]"
          >
            <MessageCircle className="h-6 w-6" />
          </Button>
        </SheetTrigger>
        <SheetContent className="w-full sm:max-w-md p-0 flex flex-col">
          {/* Chat Header */}
          <div className="bg-[#1f2c24] text-white px-4 py-4 flex items-center gap-3">
            <Avatar className="h-10 w-10 bg-[#25d366]">
              <AvatarFallback className="bg-[#25d366] text-white font-semibold">A</AvatarFallback>
            </Avatar>
            <div className="flex-1">
              <h3 className="font-semibold">Admin Support</h3>
              <p className="text-xs text-green-400">Online</p>
            </div>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setChatOpen(false)}
              className="text-white hover:bg-white/10"
            >
              <X className="h-5 w-5" />
            </Button>
          </div>

          {/* Messages Area */}
          <div className="flex-1 p-4 space-y-3 overflow-y-auto bg-[#0a0f0d]">
            {chatLoading ? (
              <div className="flex items-center justify-center h-full">
                <p className="text-gray-400">Loading messages...</p>
              </div>
            ) : messages.length === 0 ? (
              <div className="flex items-center justify-center h-full">
                <div className="text-center text-gray-400">
                  <MessageCircle className="h-12 w-12 mx-auto mb-2 opacity-50" />
                  <p>No messages yet</p>
                  <p className="text-sm mt-2">Start the conversation with admin</p>
                </div>
              </div>
            ) : (
              messages.map((msg) => {
                const isSender = msg.sender_id === currentUserId;
                return (
                  <div key={msg.id} className={`flex ${isSender ? 'justify-end' : 'justify-start'}`}>
                    <div
                      className={`max-w-[75%] rounded-lg px-3 py-2 ${
                        isSender ? 'bg-[#005c4b] text-white' : 'bg-[#1f2c24] text-white'
                      }`}
                    >
                      <p className="text-sm break-words">{msg.message}</p>
                      <div className="flex justify-end mt-1">
                        <span className="text-[10px] opacity-70">{formatTime(msg.created_at)}</span>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Input Area */}
          <div className="bg-[#1f2c24] p-3">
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
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
};

export default AgentHome;
