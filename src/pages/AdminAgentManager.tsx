import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ArrowLeft, Plus, Trash2, MapPin, MessageCircle, Users } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";

type SitePost = {
  id: string;
  title: string;
  location: string;
  price: string;
  description: string;
  created_at: string;
};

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

const AdminAgentManager = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);

  // Site posts state
  const [sitePosts, setSitePosts] = useState<SitePost[]>([]);
  const [loadingPosts, setLoadingPosts] = useState(false);
  const [postTitle, setPostTitle] = useState("");
  const [postLocation, setPostLocation] = useState("");
  const [postPrice, setPostPrice] = useState("");
  const [postDescription, setPostDescription] = useState("");
  const [creatingPost, setCreatingPost] = useState(false);

  // Agent chats state
  const [agentChats, setAgentChats] = useState<AgentChat[]>([]);
  const [loadingChats, setLoadingChats] = useState(false);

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
      setLoading(false);
      fetchSitePosts();
      fetchAgentChats();
    };

    checkAdminAccess();
  }, [navigate, toast]);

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

  const fetchAgentChats = async () => {
    setLoadingChats(true);
    try {
      const { data, error } = await supabase
        .from("agent_admin_chats")
        .select("*")
        .order("last_message_at", { ascending: false, nullsFirst: false });

      if (error) throw error;

      const chatsWithProfiles = await Promise.all(
        (data || []).map(async (chat) => {
          const { data: profile } = await supabase
            .from("profiles")
            .select("full_name, phone")
            .eq("id", chat.agent_id)
            .single();

          return { ...chat, profiles: profile };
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
      setLoadingChats(false);
    }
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
      const { error } = await supabase.from("site_posts").insert({
        title: postTitle,
        location: postLocation,
        price: postPrice,
        description: postDescription,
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
            <p className="text-sm text-muted-foreground">Manage site posts and agent support</p>
          </div>
        </div>
      </header>

      {/* Content */}
      <main className="max-w-6xl mx-auto px-4 py-8">
        <Tabs defaultValue="sites" className="space-y-6">
          <TabsList className="grid w-full max-w-md grid-cols-2">
            <TabsTrigger value="sites" className="gap-2">
              <MapPin className="h-4 w-4" />
              Site Posts
            </TabsTrigger>
            <TabsTrigger value="support" className="gap-2">
              <MessageCircle className="h-4 w-4" />
              Agent Support
            </TabsTrigger>
          </TabsList>

          {/* Site Posts Tab */}
          <TabsContent value="sites" className="space-y-6">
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
                    <div className="space-y-2">
                      <Label htmlFor="postLocation">Location</Label>
                      <Input
                        id="postLocation"
                        placeholder="e.g., Hyderabad, Telangana"
                        value={postLocation}
                        onChange={(e) => setPostLocation(e.target.value)}
                        required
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
                        className="flex items-start justify-between p-4 border rounded-lg"
                      >
                        <div className="flex-1 min-w-0">
                          <h4 className="font-semibold">{post.title}</h4>
                          <p className="text-sm text-muted-foreground flex items-center gap-1">
                            <MapPin className="h-3 w-3" />
                            {post.location}
                          </p>
                          <p className="text-sm font-medium text-primary mt-1">{post.price}</p>
                          <p className="text-sm text-muted-foreground line-clamp-2 mt-1">
                            {post.description}
                          </p>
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
          </TabsContent>

          {/* Agent Support Tab */}
          <TabsContent value="support" className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Users className="h-5 w-5" />
                  Agent Conversations
                </CardTitle>
                <CardDescription>
                  View and respond to agent messages
                </CardDescription>
              </CardHeader>
              <CardContent>
                {loadingChats ? (
                  <p className="text-muted-foreground text-center py-8">Loading chats...</p>
                ) : agentChats.length === 0 ? (
                  <div className="text-center py-8">
                    <MessageCircle className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
                    <p className="text-muted-foreground">No agent conversations yet</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {agentChats.map((chat) => (
                      <div
                        key={chat.id}
                        onClick={() => handleOpenChat(chat.id)}
                        className="flex items-center gap-4 p-4 rounded-lg border hover:bg-muted/50 cursor-pointer transition-colors"
                      >
                        <div className="h-12 w-12 rounded-full bg-primary flex items-center justify-center">
                          <span className="text-primary-foreground font-semibold text-lg">
                            {chat.profiles?.full_name?.charAt(0).toUpperCase() || 'A'}
                          </span>
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between">
                            <div>
                              <h4 className="font-semibold">
                                {chat.profiles?.full_name || 'Agent'}
                              </h4>
                              <p className="text-sm text-primary">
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
                        <MessageCircle className="h-5 w-5 text-muted-foreground" />
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </main>
    </div>
  );
};

export default AdminAgentManager;
