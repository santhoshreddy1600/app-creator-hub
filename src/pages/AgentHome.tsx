import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { MessageCircle, Building2, MapPin, IndianRupee } from "lucide-react";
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

const AgentHome = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [posts, setPosts] = useState<SitePost[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const checkAuth = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        navigate("/agent-auth");
        return;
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

      fetchPosts();
    };

    checkAuth();
  }, [navigate, toast]);

  const fetchPosts = async () => {
    try {
      // Mock data for now - you can replace with actual DB query
      const mockPosts: SitePost[] = [
        {
          id: "1",
          title: "Premium Residential Plot",
          location: "Miyapur, Hyderabad",
          price: "45 Lakhs",
          description: "150 sq yards, HMDA approved, near main road. Great investment opportunity!",
          created_at: new Date().toISOString(),
        },
        {
          id: "2",
          title: "Commercial Land",
          location: "Gachibowli, Hyderabad",
          price: "1.2 Crores",
          description: "500 sq yards, perfect for business setup. Excellent connectivity.",
          created_at: new Date(Date.now() - 86400000).toISOString(),
        },
      ];
      setPosts(mockPosts);
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Error loading posts",
        description: error.message,
      });
    } finally {
      setLoading(false);
    }
  };

  const handleContactAdmin = () => {
    // Redirect to WhatsApp or chat page
    window.open("https://wa.me/919550160332", "_blank");
  };

  const formatTime = (dateString: string) => {
    const date = new Date(dateString);
    const now = new Date();
    const diffInHours = Math.floor((now.getTime() - date.getTime()) / (1000 * 60 * 60));
    
    if (diffInHours < 24) {
      return date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    } else if (diffInHours < 48) {
      return 'Yesterday';
    } else {
      return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    }
  };

  return (
    <div className="min-h-screen bg-[#0a0f0d] flex flex-col">
      {/* WhatsApp-style Header */}
      <header className="bg-[#1f2c24] text-white px-4 py-3 flex items-center justify-between sticky top-0 z-10 shadow-lg">
        <div className="flex items-center gap-3">
          <Avatar className="h-10 w-10 bg-[#25d366]">
            <AvatarFallback className="bg-[#25d366] text-white font-semibold">
              A
            </AvatarFallback>
          </Avatar>
          <div>
            <h1 className="text-lg font-semibold">Admin Updates</h1>
            <p className="text-xs text-green-400">Site details & opportunities</p>
          </div>
        </div>
        <Button
          onClick={handleContactAdmin}
          size="icon"
          className="bg-[#25d366] hover:bg-[#20bd5a] text-white rounded-full shadow-lg"
        >
          <MessageCircle className="h-5 w-5" />
        </Button>
      </header>

      {/* Chat Messages Area */}
      <main className="flex-1 p-4 space-y-3 overflow-y-auto">
        {loading ? (
          <div className="flex items-center justify-center h-full">
            <p className="text-gray-400">Loading...</p>
          </div>
        ) : posts.length === 0 ? (
          <div className="flex items-center justify-center h-full">
            <p className="text-gray-400">No posts yet</p>
          </div>
        ) : (
          posts.map((post) => (
            <div key={post.id} className="flex justify-start">
              <Card className="max-w-[85%] bg-[#1f2c24] border-none shadow-md">
                <CardContent className="p-3 space-y-2">
                  {/* Post Header */}
                  <div className="flex items-center gap-2">
                    <Building2 className="h-4 w-4 text-[#25d366]" />
                    <h3 className="text-white font-semibold text-sm">{post.title}</h3>
                  </div>
                  
                  {/* Location */}
                  <div className="flex items-center gap-2 text-gray-300">
                    <MapPin className="h-3.5 w-3.5" />
                    <span className="text-xs">{post.location}</span>
                  </div>
                  
                  {/* Price */}
                  <div className="flex items-center gap-2 text-[#25d366] font-semibold">
                    <IndianRupee className="h-4 w-4" />
                    <span className="text-sm">{post.price}</span>
                  </div>
                  
                  {/* Description */}
                  <p className="text-gray-300 text-sm leading-relaxed">
                    {post.description}
                  </p>
                  
                  {/* Time stamp */}
                  <div className="flex justify-end">
                    <span className="text-[10px] text-gray-500">
                      {formatTime(post.created_at)}
                    </span>
                  </div>
                  
                  {/* Contact Button */}
                  <Button
                    onClick={handleContactAdmin}
                    size="sm"
                    className="w-full bg-[#25d366] hover:bg-[#20bd5a] text-white text-xs"
                  >
                    <MessageCircle className="h-3 w-3 mr-1" />
                    Contact Admin for Details
                  </Button>
                </CardContent>
              </Card>
            </div>
          ))
        )}
      </main>

      {/* WhatsApp-style Bottom Info */}
      <div className="bg-[#1f2c24] text-center py-2 text-xs text-gray-400">
        Tap the chat icon to contact admin
      </div>
    </div>
  );
};

export default AgentHome;
