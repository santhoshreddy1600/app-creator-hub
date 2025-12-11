import { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ArrowLeft, Plus, Trash2, MapPin, ImagePlus, X, UserPlus, MessageCircle, Send, User } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { formatDistanceToNow } from "date-fns";
import { GoogleMapsLocationPicker } from "@/components/GoogleMapsLocationPicker";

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

type Agent = {
  id: string;
  full_name: string | null;
  phone: string | null;
};

type AgentChat = {
  id: string;
  agent_id: string;
  last_message: string | null;
  last_message_at: string | null;
  agent?: Agent;
};

type Message = {
  id: string;
  chat_id: string;
  sender_id: string;
  message: string;
  created_at: string;
  is_read: boolean;
};

const AdminAgentManager = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Site posts state
  const [sitePosts, setSitePosts] = useState<SitePost[]>([]);
  const [loadingPosts, setLoadingPosts] = useState(false);
  const [postTitle, setPostTitle] = useState("");
  const [postLocation, setPostLocation] = useState("");
  const [postPrice, setPostPrice] = useState("");
  const [postDescription, setPostDescription] = useState("");
  const [postDeadline, setPostDeadline] = useState("");
  const [postImages, setPostImages] = useState<File[]>([]);
  const [imagePreview, setImagePreview] = useState<string[]>([]);
  const [creatingPost, setCreatingPost] = useState(false);

  // Agent creation state
  const [agentEmail, setAgentEmail] = useState("");
  const [agentPassword, setAgentPassword] = useState("");
  const [agentPhone, setAgentPhone] = useState("");
  const [agentName, setAgentName] = useState("");
  const [creatingAgent, setCreatingAgent] = useState(false);

  // Agent Support Chat state
  const [agents, setAgents] = useState<Agent[]>([]);
  const [agentChats, setAgentChats] = useState<AgentChat[]>([]);
  const [selectedChat, setSelectedChat] = useState<AgentChat | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [newMessage, setNewMessage] = useState("");
  const [sendingMessage, setSendingMessage] = useState(false);
  const [chatDialogOpen, setChatDialogOpen] = useState(false);
  const [adminId, setAdminId] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const checkAdminAccess = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        toast({
          variant: "destructive",
          title: "Authentication required",
          description: "Please sign in to access this page.",
        });
        navigate("/auth");
        return;
      }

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
      setAdminId(session.user.id);
      setLoading(false);
      fetchSitePosts();
      fetchAgentChats();
    };

    checkAdminAccess();
  }, [navigate, toast]);

  const fetchAgentChats = async () => {
    try {
      // Get all agents
      const { data: agentRoles } = await supabase
        .from("user_roles")
        .select("user_id")
        .eq("role", "agent");

      if (!agentRoles || agentRoles.length === 0) return;

      const agentIds = agentRoles.map(r => r.user_id);

      // Get agent profiles
      const { data: agentProfiles } = await supabase
        .from("profiles")
        .select("id, full_name, phone")
        .in("id", agentIds);

      setAgents(agentProfiles || []);

      // Get existing chats
      const { data: chats } = await supabase
        .from("agent_admin_chats")
        .select("*")
        .order("last_message_at", { ascending: false });

      // Combine chats with agent info
      const chatsWithAgents = (chats || []).map(chat => ({
        ...chat,
        agent: agentProfiles?.find(a => a.id === chat.agent_id)
      }));

      setAgentChats(chatsWithAgents);
    } catch (error) {
      console.error("Error fetching agent chats:", error);
    }
  };

  const openChatWithAgent = async (agent: Agent) => {
    // Check if chat exists
    let chat = agentChats.find(c => c.agent_id === agent.id);

    if (!chat) {
      // Create new chat
      const { data, error } = await supabase
        .from("agent_admin_chats")
        .insert({ agent_id: agent.id })
        .select()
        .single();

      if (error) {
        toast({
          variant: "destructive",
          title: "Error creating chat",
          description: error.message,
        });
        return;
      }

      chat = { ...data, agent };
      setAgentChats(prev => [chat!, ...prev]);
    }

    setSelectedChat(chat);
    setChatDialogOpen(true);
    fetchMessages(chat.id);
  };

  const fetchMessages = async (chatId: string) => {
    const { data, error } = await supabase
      .from("agent_admin_messages")
      .select("*")
      .eq("chat_id", chatId)
      .order("created_at", { ascending: true });

    if (!error) {
      setMessages(data || []);
      setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: "smooth" }), 100);
    }
  };

  const handleSendMessage = async () => {
    if (!newMessage.trim() || !selectedChat || !adminId) return;

    setSendingMessage(true);
    try {
      const { error } = await supabase.from("agent_admin_messages").insert({
        chat_id: selectedChat.id,
        sender_id: adminId,
        message: newMessage.trim(),
      });

      if (error) throw error;

      // Update chat's last message
      await supabase
        .from("agent_admin_chats")
        .update({
          last_message: newMessage.trim(),
          last_message_at: new Date().toISOString(),
        })
        .eq("id", selectedChat.id);

      setNewMessage("");
      fetchMessages(selectedChat.id);
      fetchAgentChats();
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Error sending message",
        description: error.message,
      });
    } finally {
      setSendingMessage(false);
    }
  };

  // Subscribe to new messages
  useEffect(() => {
    if (!selectedChat) return;

    const channel = supabase
      .channel(`admin-chat-${selectedChat.id}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "agent_admin_messages",
          filter: `chat_id=eq.${selectedChat.id}`,
        },
        () => {
          fetchMessages(selectedChat.id);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [selectedChat]);

  const fetchSitePosts = async () => {
    setLoadingPosts(true);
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
      setLoadingPosts(false);
    }
  };

  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length + postImages.length > 5) {
      toast({
        variant: "destructive",
        title: "Too many images",
        description: "Maximum 5 images allowed per post.",
      });
      return;
    }

    setPostImages(prev => [...prev, ...files]);
    
    // Create previews
    files.forEach(file => {
      const reader = new FileReader();
      reader.onloadend = () => {
        setImagePreview(prev => [...prev, reader.result as string]);
      };
      reader.readAsDataURL(file);
    });
  };

  const removeImage = (index: number) => {
    setPostImages(prev => prev.filter((_, i) => i !== index));
    setImagePreview(prev => prev.filter((_, i) => i !== index));
  };

  const uploadImages = async (): Promise<string[]> => {
    const uploadedUrls: string[] = [];
    
    for (const file of postImages) {
      const fileExt = file.name.split('.').pop();
      const fileName = `${Date.now()}-${Math.random().toString(36).substring(7)}.${fileExt}`;
      
      const { error: uploadError, data } = await supabase.storage
        .from('site-post-images')
        .upload(fileName, file);

      if (uploadError) throw uploadError;

      const { data: { publicUrl } } = supabase.storage
        .from('site-post-images')
        .getPublicUrl(fileName);

      uploadedUrls.push(publicUrl);
    }
    
    return uploadedUrls;
  };

  const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!postTitle || !postLocation || !postPrice || !postDescription) {
      toast({
        variant: "destructive",
        title: "Missing fields",
        description: "Please fill in all fields.",
      });
      return;
    }

    setCreatingPost(true);
    try {
      // Upload images first
      let imageUrls: string[] = [];
      if (postImages.length > 0) {
        imageUrls = await uploadImages();
      }

      const { error } = await supabase.from("site_posts").insert({
        title: postTitle,
        location: postLocation,
        price: postPrice,
        description: postDescription,
        deadline: postDeadline || null,
        images: imageUrls.length > 0 ? imageUrls : null,
      });

      if (error) throw error;

      toast({
        title: "Site post created",
        description: "The site has been posted for agents to view.",
      });

      setPostTitle("");
      setPostLocation("");
      setPostPrice("");
      setPostDescription("");
      setPostDeadline("");
      setPostImages([]);
      setImagePreview([]);
      fetchSitePosts();
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Error creating post",
        description: error.message,
      });
    } finally {
      setCreatingPost(false);
    }
  };

  const handleDeletePost = async (postId: string) => {
    if (!confirm("Are you sure you want to delete this site post?")) return;

    try {
      const { error } = await supabase
        .from("site_posts")
        .delete()
        .eq("id", postId);

      if (error) throw error;

      toast({
        title: "Post deleted",
        description: "The site post has been removed.",
      });

      fetchSitePosts();
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Error deleting post",
        description: error.message,
      });
    }
  };

  const handleCreateAgent = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingAgent(true);

    try {
      const { data, error } = await supabase.functions.invoke("create-agent", {
        body: {
          email: agentEmail,
          password: agentPassword,
          phone: agentPhone,
          name: agentName,
        },
      });

      if (error) {
        throw new Error(error.message || "Failed to create agent");
      }

      if (!data.success) {
        throw new Error(data.error || "Failed to create agent");
      }

      toast({
        title: "Agent account created!",
        description: `Login credentials: ${agentEmail} / ${agentPassword}`,
      });

      setAgentEmail("");
      setAgentPassword("");
      setAgentPhone("");
      setAgentName("");
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Error creating agent",
        description: error.message,
      });
    } finally {
      setCreatingAgent(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p className="text-muted-foreground">Loading...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="sticky top-0 bg-background border-b border-border z-40">
        <div className="max-w-6xl mx-auto px-4 py-4 flex items-center gap-4">
          <Button variant="ghost" size="icon" onClick={() => navigate("/admin")}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div>
            <h1 className="text-2xl font-bold">Agent Manager</h1>
            <p className="text-sm text-muted-foreground">Manage site posts for agents</p>
          </div>
        </div>
      </header>

      {/* Content */}
      <main className="max-w-6xl mx-auto px-4 py-8 space-y-6">
        {/* Add New Site Form */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Plus className="h-5 w-5" />
              Add New Site
            </CardTitle>
            <CardDescription>
              Create a new site listing for agents to view
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreatePost} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="postTitle">Site Title</Label>
                  <Input
                    id="postTitle"
                    placeholder="e.g., Prime Commercial Plot"
                    value={postTitle}
                    onChange={(e) => setPostTitle(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-2 md:col-span-2">
                  <Label htmlFor="postLocation">Location</Label>
                  <GoogleMapsLocationPicker
                    value={postLocation}
                    onChange={(location) => setPostLocation(location)}
                    placeholder="Search for location..."
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="postPrice">Price</Label>
                <Input
                  id="postPrice"
                  placeholder="e.g., ₹50 Lakhs"
                  value={postPrice}
                  onChange={(e) => setPostPrice(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="postDescription">Description</Label>
                <Textarea
                  id="postDescription"
                  placeholder="Enter site details, amenities, nearby landmarks..."
                  value={postDescription}
                  onChange={(e) => setPostDescription(e.target.value)}
                  rows={4}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="postDeadline">Deadline (Optional)</Label>
                <Input
                  id="postDeadline"
                  type="date"
                  value={postDeadline}
                  onChange={(e) => setPostDeadline(e.target.value)}
                />
              </div>
              
              {/* Image Upload */}
              <div className="space-y-2">
                <Label>Images (Optional, max 5)</Label>
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleImageSelect}
                  accept="image/*"
                  multiple
                  className="hidden"
                />
                <div className="flex flex-wrap gap-3">
                  {imagePreview.map((preview, index) => (
                    <div key={index} className="relative group">
                      <img
                        src={preview}
                        alt={`Preview ${index + 1}`}
                        className="h-20 w-20 object-cover rounded-lg border"
                      />
                      <button
                        type="button"
                        onClick={() => removeImage(index)}
                        className="absolute -top-2 -right-2 bg-destructive text-destructive-foreground rounded-full p-1 opacity-0 group-hover:opacity-100 transition-opacity"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                  {postImages.length < 5 && (
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="h-20 w-20 border-2 border-dashed border-muted-foreground/30 rounded-lg flex items-center justify-center hover:border-primary transition-colors"
                    >
                      <ImagePlus className="h-6 w-6 text-muted-foreground" />
                    </button>
                  )}
                </div>
              </div>

              <Button type="submit" disabled={creatingPost}>
                {creatingPost ? "Creating..." : "Create Site Post"}
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Existing Site Posts */}
        <Card>
          <CardHeader>
            <CardTitle>Existing Site Posts</CardTitle>
            <CardDescription>
              {sitePosts.length} site{sitePosts.length !== 1 ? 's' : ''} posted for agents
            </CardDescription>
          </CardHeader>
          <CardContent>
            {loadingPosts ? (
              <p className="text-muted-foreground text-center py-8">Loading posts...</p>
            ) : sitePosts.length === 0 ? (
              <div className="text-center py-8">
                <MapPin className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
                <p className="text-muted-foreground">No site posts yet</p>
              </div>
            ) : (
              <div className="space-y-4">
                {sitePosts.map((post) => (
                  <div
                    key={post.id}
                    className="flex items-start gap-4 p-4 border rounded-lg"
                  >
                    {/* Thumbnail */}
                    {post.images && post.images.length > 0 && (
                      <img
                        src={post.images[0]}
                        alt={post.title}
                        className="h-20 w-20 object-cover rounded-lg flex-shrink-0"
                      />
                    )}
                    <div className="flex-1 min-w-0">
                      <h4 className="font-semibold">{post.title}</h4>
                      <p className="text-sm text-muted-foreground flex items-center gap-1">
                        <MapPin className="h-3 w-3" />
                        {post.location}
                      </p>
                      <p className="text-sm font-medium text-primary mt-1">{post.price}</p>
                      {post.deadline && (
                        <p className="text-sm text-orange-600 mt-1">
                          Deadline: {new Date(post.deadline).toLocaleDateString()}
                        </p>
                      )}
                      <p className="text-sm text-muted-foreground line-clamp-2 mt-1">
                        {post.description}
                      </p>
                      {post.images && post.images.length > 1 && (
                        <p className="text-xs text-muted-foreground mt-1">
                          +{post.images.length - 1} more image{post.images.length > 2 ? 's' : ''}
                        </p>
                      )}
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="text-destructive hover:text-destructive hover:bg-destructive/10"
                      onClick={() => handleDeletePost(post.id)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Create Agent Account */}
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <UserPlus className="h-5 w-5" />
              <CardTitle>Create Agent Account</CardTitle>
            </div>
            <CardDescription>
              Create a new agent account and provide login credentials
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreateAgent} className="grid gap-4 max-w-2xl">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="agentName">Full Name</Label>
                  <Input
                    id="agentName"
                    placeholder="Enter agent's name"
                    value={agentName}
                    onChange={(e) => setAgentName(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="agentPhone">Phone Number</Label>
                  <Input
                    id="agentPhone"
                    type="tel"
                    placeholder="Enter phone number"
                    value={agentPhone}
                    onChange={(e) => setAgentPhone(e.target.value)}
                    required
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="agentEmail">Email</Label>
                  <Input
                    id="agentEmail"
                    type="email"
                    placeholder="agent@example.com"
                    value={agentEmail}
                    onChange={(e) => setAgentEmail(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="agentPassword">Password</Label>
                  <Input
                    id="agentPassword"
                    type="text"
                    placeholder="Enter password"
                    value={agentPassword}
                    onChange={(e) => setAgentPassword(e.target.value)}
                    required
                  />
                </div>
              </div>
              <Button type="submit" disabled={creatingAgent} className="w-fit">
                {creatingAgent ? "Creating..." : "Create Agent Account"}
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Agent Support */}
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <MessageCircle className="h-5 w-5" />
              <CardTitle>Agent Support</CardTitle>
            </div>
            <CardDescription>
              Chat directly with agents to provide support
            </CardDescription>
          </CardHeader>
          <CardContent>
            {agents.length === 0 ? (
              <div className="text-center py-8">
                <User className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
                <p className="text-muted-foreground">No agents registered yet</p>
              </div>
            ) : (
              <div className="space-y-3">
                {agents.map((agent) => {
                  const chat = agentChats.find(c => c.agent_id === agent.id);
                  return (
                    <div
                      key={agent.id}
                      className="flex items-center justify-between p-4 border rounded-lg hover:bg-accent/50 transition-colors"
                    >
                      <div className="flex items-center gap-3">
                        <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center">
                          <User className="h-5 w-5 text-primary" />
                        </div>
                        <div>
                          <p className="font-medium">{agent.full_name || "Agent"}</p>
                          <p className="text-sm text-muted-foreground">{agent.phone}</p>
                          {chat?.last_message && (
                            <p className="text-xs text-muted-foreground line-clamp-1 max-w-[200px]">
                              {chat.last_message}
                            </p>
                          )}
                        </div>
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => openChatWithAgent(agent)}
                        className="gap-2"
                      >
                        <MessageCircle className="h-4 w-4" />
                        Chat
                      </Button>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </main>

      {/* Chat Dialog */}
      <Dialog open={chatDialogOpen} onOpenChange={setChatDialogOpen}>
        <DialogContent className="max-w-lg h-[600px] flex flex-col p-0">
          <DialogHeader className="p-4 border-b">
            <DialogTitle className="flex items-center gap-2">
              <User className="h-5 w-5" />
              {selectedChat?.agent?.full_name || "Agent Chat"}
            </DialogTitle>
          </DialogHeader>
          
          <ScrollArea className="flex-1 p-4">
            <div className="space-y-3">
              {messages.length === 0 ? (
                <p className="text-center text-muted-foreground py-8">
                  No messages yet. Start the conversation!
                </p>
              ) : (
                messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex ${msg.sender_id === adminId ? "justify-end" : "justify-start"}`}
                  >
                    <div
                      className={`max-w-[80%] rounded-lg px-3 py-2 ${
                        msg.sender_id === adminId
                          ? "bg-primary text-primary-foreground"
                          : "bg-muted"
                      }`}
                    >
                      <p className="text-sm">{msg.message}</p>
                      <p className="text-xs opacity-70 mt-1">
                        {formatDistanceToNow(new Date(msg.created_at), { addSuffix: true })}
                      </p>
                    </div>
                  </div>
                ))
              )}
              <div ref={messagesEndRef} />
            </div>
          </ScrollArea>

          <div className="p-4 border-t flex gap-2">
            <Input
              placeholder="Type a message..."
              value={newMessage}
              onChange={(e) => setNewMessage(e.target.value)}
              onKeyPress={(e) => e.key === "Enter" && !sendingMessage && handleSendMessage()}
              disabled={sendingMessage}
            />
            <Button onClick={handleSendMessage} disabled={sendingMessage || !newMessage.trim()}>
              <Send className="h-4 w-4" />
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default AdminAgentManager;