import { NavigationBar } from "@/components/NavigationBar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Textarea } from "@/components/ui/textarea";
import { ArrowLeft, Check, X, UserPlus, MessageCircle, Users, Megaphone, Trash2, Download } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import * as XLSX from "xlsx";

type ArchitectPlan = {
  id: string;
  user_id: string;
  sqft: number;
  bhk: number;
  facing: string;
  floors: number;
  plan_type: string;
  amount: number;
  payment_status: string;
  utr_number: string | null;
  created_at: string;
  width: number | null;
  length: number | null;
  profiles: {
    full_name: string | null;
    phone: string;
  } | null;
};

type AgentProfile = {
  id: string;
  full_name: string | null;
  phone: string;
  avatar_url: string | null;
  created_at: string;
};

type SitePost = {
  id: string;
  title: string;
  location: string;
  price: string;
  description: string;
  created_at: string;
};

const Admin = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  
  // State management
  const [plansWithUtr, setPlansWithUtr] = useState<ArchitectPlan[]>([]);
  const [plansWithoutUtr, setPlansWithoutUtr] = useState<ArchitectPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  
  // Agent creation state
  const [agentEmail, setAgentEmail] = useState("");
  const [agentPassword, setAgentPassword] = useState("");
  const [agentPhone, setAgentPhone] = useState("");
  const [agentName, setAgentName] = useState("");
  const [creatingAgent, setCreatingAgent] = useState(false);
  
  // Agents list state
  const [agents, setAgents] = useState<AgentProfile[]>([]);
  const [loadingAgents, setLoadingAgents] = useState(false);
  
  // All users state
  const [allUsers, setAllUsers] = useState<AgentProfile[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  
  // All properties state
  const [allProperties, setAllProperties] = useState<any[]>([]);
  const [loadingProperties, setLoadingProperties] = useState(false);
  
  // Site posts state
  const [postTitle, setPostTitle] = useState("");
  const [postLocation, setPostLocation] = useState("");
  const [postPrice, setPostPrice] = useState("");
  const [postDescription, setPostDescription] = useState("");
  const [creatingPost, setCreatingPost] = useState(false);
  const [sitePosts, setSitePosts] = useState<SitePost[]>([]);
  const [loadingPosts, setLoadingPosts] = useState(false);

  useEffect(() => {
    const checkAdminAccess = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        toast({
          variant: "destructive",
          title: "Authentication required",
          description: "Please sign in to access admin panel.",
        });
        navigate("/auth");
        return;
      }

      // Try to bootstrap admin role for current user
      const { error: bootstrapError } = await supabase.rpc("bootstrap_admin_role");
      
      if (bootstrapError) {
        console.log("Bootstrap admin role result:", bootstrapError);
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
          description: "You don't have admin permissions. Please contact support to get admin access.",
        });
        navigate("/");
        return;
      }

      setIsAdmin(true);
      
      // Also give admin the agent role so they can see agent interface
      const { error: agentRoleError } = await supabase.rpc("add_agent_role");
      
      if (agentRoleError) {
        console.error("Failed to assign agent role to admin:", agentRoleError);
      }
      
      fetchPlans();
      fetchAgents();
      fetchAllUsers();
      fetchAllProperties();
      fetchSitePosts();
    };

    checkAdminAccess();
  }, [navigate, toast]);

  const fetchPlans = async () => {
    try {
      const { data, error } = await supabase
        .from("architect_plans")
        .select(`
          *,
          profiles (
            full_name,
            phone
          )
        `)
        .in("payment_status", ["pending", "processing"])
        .order("created_at", { ascending: false });

      if (error) throw error;
      
      // Split plans into two categories
      const withUtr = (data || []).filter(plan => plan.payment_status === "processing" && plan.utr_number);
      const withoutUtr = (data || []).filter(plan => plan.payment_status === "pending" && !plan.utr_number);
      
      setPlansWithUtr(withUtr);
      setPlansWithoutUtr(withoutUtr);
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Error fetching plans",
        description: error.message,
      });
    } finally {
      setLoading(false);
    }
  };

  const fetchAgents = async () => {
    setLoadingAgents(true);
    try {
      // Get all users with agent role
      const { data: agentRoles, error: rolesError } = await supabase
        .from("user_roles")
        .select("user_id")
        .eq("role", "agent");

      if (rolesError) throw rolesError;

      if (!agentRoles || agentRoles.length === 0) {
        setAgents([]);
        return;
      }

      // Get profiles for all agents
      const agentIds = agentRoles.map(role => role.user_id);
      const { data: profiles, error: profilesError } = await supabase
        .from("profiles")
        .select("*")
        .in("id", agentIds)
        .order("created_at", { ascending: false });

      if (profilesError) throw profilesError;

      setAgents(profiles || []);
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Error fetching agents",
        description: error.message,
      });
    } finally {
      setLoadingAgents(false);
    }
  };

  const fetchAllUsers = async () => {
    setLoadingUsers(true);
    try {
      const { data: profiles, error } = await supabase
        .from("profiles")
        .select("*")
        .order("created_at", { ascending: false });

      if (error) throw error;

      setAllUsers(profiles || []);
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Error fetching users",
        description: error.message,
      });
    } finally {
      setLoadingUsers(false);
    }
  };

  const fetchAllProperties = async () => {
    setLoadingProperties(true);
    try {
      const { data, error } = await supabase
        .from("properties")
        .select(`
          *,
          profiles (
            full_name,
            phone
          )
        `)
        .order("created_at", { ascending: false });

      if (error) throw error;

      setAllProperties(data || []);
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Error fetching properties",
        description: error.message,
      });
    } finally {
      setLoadingProperties(false);
    }
  };

  const handleDeleteProperty = async (propertyId: string) => {
    if (!confirm("Are you sure you want to delete this property? This action cannot be undone.")) {
      return;
    }

    try {
      const { error } = await supabase
        .from("properties")
        .delete()
        .eq("id", propertyId);

      if (error) throw error;

      toast({
        title: "Property deleted",
        description: "The property has been successfully deleted.",
      });

      fetchAllProperties();
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Error deleting property",
        description: error.message,
      });
    }
  };

  const exportToExcel = (data: any[], filename: string) => {
    const worksheet = XLSX.utils.json_to_sheet(data);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Sheet1");
    XLSX.writeFile(workbook, filename);
    
    toast({
      title: "Export successful",
      description: `${filename} has been downloaded`,
    });
  };

  const handleExportAgents = () => {
    const exportData = agents.map((agent, index) => ({
      "S.No": index + 1,
      "Name": agent.full_name || "N/A",
      "Phone": agent.phone,
      "Joined Date": new Date(agent.created_at).toLocaleDateString(),
    }));

    exportToExcel(exportData, "agents_list.xlsx");
  };

  const handleExportUsers = () => {
    const exportData = allUsers.map((user, index) => ({
      "S.No": index + 1,
      "Name": user.full_name || "N/A",
      "Phone": user.phone,
      "Joined Date": new Date(user.created_at).toLocaleDateString(),
    }));

    exportToExcel(exportData, "users_list.xlsx");
  };

  const handleAutoGenerateUsers = async () => {
    try {
      toast({
        title: "Generating...",
        description: "Creating users data file in cloud storage",
      });

      const { data, error } = await supabase.functions.invoke("auto-export-user");

      if (error) throw error;

      toast({
        title: "Success!",
        description: data.message || "Users data file generated and saved to cloud storage. You can access it from the storage panel.",
      });
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Generation failed",
        description: error.message,
      });
    }
  };

  const handleAutoGenerateAgents = async () => {
    try {
      toast({
        title: "Generating...",
        description: "Creating agents data file in cloud storage",
      });

      const { data, error } = await supabase.functions.invoke("auto-export-agent");

      if (error) throw error;

      toast({
        title: "Success!",
        description: data.message || "Agents data file generated and saved to cloud storage. You can access it from the storage panel.",
      });
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Generation failed",
        description: error.message,
      });
    }
  };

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

  const handleApprove = async (planId: string) => {
    try {
      const { error } = await supabase
        .from("architect_plans")
        .update({ payment_status: "approved" })
        .eq("id", planId);

      if (error) throw error;

      toast({
        title: "Plan approved",
        description: "Generating floor plan... This may take a moment.",
      });

      // Trigger plan generation
      const plan = [...plansWithUtr, ...plansWithoutUtr].find(p => p.id === planId);
      if (plan) {
        const { data, error: genError } = await supabase.functions.invoke("generate-house-plan", {
          body: {
            planId: plan.id,
            sqft: plan.sqft,
            bhk: plan.bhk,
            facing: plan.facing,
            width: plan.width,
            length: plan.length,
            floors: plan.floors,
          },
        });

        if (genError) {
          let errorMessage = "Failed to generate floor plan. Please try again.";
          
          // Handle specific error types
          if (genError.message?.includes("payment") || genError.message?.includes("credits")) {
            errorMessage = "AI service requires additional credits. Please add credits to your Lovable workspace to continue generating floor plans. Visit Settings → Workspace → Usage.";
          } else if (genError.message?.includes("fetch failed")) {
            errorMessage = "Network error. Please check your connection and try again.";
          } else if (genError.message?.includes("timeout")) {
            errorMessage = "Generation timed out. The AI service may be busy. Please try again in a few minutes.";
          } else if (genError.message?.includes("capacity")) {
            errorMessage = "AI service is at capacity. Please try again in a few minutes.";
          } else if (genError.message?.includes("loading")) {
            errorMessage = "AI model is loading. Please wait a moment and try again.";
          } else if (genError.message) {
            errorMessage = genError.message;
          }

          toast({
            variant: "destructive",
            title: "Generation failed",
            description: errorMessage,
            duration: 8000,
          });
        } else if (data && !data.success) {
          // Handle error from the function response body
          let errorMessage = data.error || "An unexpected error occurred";
          
          // Handle payment/credit errors from response
          if (data.errorType === "payment_required" || errorMessage.includes("credits")) {
            errorMessage = "AI service requires additional credits. Please add credits to your Lovable workspace to continue generating floor plans. Visit Settings → Workspace → Usage.";
          }
          
          toast({
            variant: "destructive",
            title: "Generation failed",
            description: errorMessage,
            duration: 8000,
          });
        } else {
          toast({
            title: "Success!",
            description: "Floor plan generated successfully",
          });
        }
      }

      fetchPlans();
    } catch (error: any) {
      let errorMessage = "Failed to approve plan. Please try again.";
      
      if (error.message?.includes("network") || error.message?.includes("fetch")) {
        errorMessage = "Network error. Please check your connection and try again.";
      } else if (error.message) {
        errorMessage = error.message;
      }

      toast({
        variant: "destructive",
        title: "Error approving plan",
        description: errorMessage,
      });
    }
  };

  const handleReject = async (planId: string) => {
    try {
      const { error } = await supabase
        .from("architect_plans")
        .update({ payment_status: "rejected" })
        .eq("id", planId);

      if (error) throw error;

      toast({
        title: "Plan rejected",
        description: "The plan request has been rejected.",
      });

      fetchPlans();
    } catch (error: any) {
      let errorMessage = "Failed to reject plan. Please try again.";
      
      if (error.message?.includes("network") || error.message?.includes("fetch")) {
        errorMessage = "Network error. Please check your connection and try again.";
      } else if (error.message) {
        errorMessage = error.message;
      }

      toast({
        variant: "destructive",
        title: "Error rejecting plan",
        description: errorMessage,
      });
    }
  };

  const handleCreateAgent = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingAgent(true);

    try {
      // Check if email or phone already exists
      const { data: existingProfiles, error: checkError } = await supabase
        .from("profiles")
        .select("phone")
        .eq("phone", agentPhone)
        .maybeSingle();

      if (checkError && checkError.code !== 'PGRST116') {
        throw checkError;
      }

      if (existingProfiles) {
        throw new Error("An agent with this phone number already exists. Please use a different phone number.");
      }

      // Create auth user
      const { data, error } = await supabase.auth.signUp({
        email: agentEmail,
        password: agentPassword,
        options: {
          data: {
            phone: agentPhone || "",
            full_name: agentName || "Agent",
          },
        },
      });

      if (error) {
        if (error.message.includes("already registered")) {
          throw new Error("This email is already registered. Please use a different email.");
        }
        if (error.message.includes("duplicate") || error.message.includes("unique constraint") || error.message.includes("profiles_phone_key")) {
          throw new Error("This phone number is already registered. Please use a different phone number.");
        }
        if (error.message.includes("Database error saving new user")) {
          throw new Error("This phone number or email is already registered. Please use different credentials.");
        }
        throw error;
      }

      // Add agent role
      if (data.user) {
        // Wait a moment for the profile to be created by the trigger
        await new Promise(resolve => setTimeout(resolve, 1000));
        
        const { error: roleError } = await supabase.rpc("admin_add_agent_role", {
          target_user_id: data.user.id
        });

        if (roleError) {
          console.error("Role error:", roleError);
          throw new Error(`Failed to assign agent role: ${roleError.message}`);
        }

        toast({
          title: "Agent account created!",
          description: `Login credentials: ${agentEmail} / ${agentPassword}`,
        });
      }

      // Reset form
      setAgentEmail("");
      setAgentPassword("");
      setAgentPhone("");
      setAgentName("");
      
      // Refresh agents list
      fetchAgents();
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

  const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault();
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
        title: "Post created!",
        description: "Site details posted successfully for agents.",
      });

      // Reset form
      setPostTitle("");
      setPostLocation("");
      setPostPrice("");
      setPostDescription("");

      // Refresh posts list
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
    try {
      const { error } = await supabase
        .from("site_posts")
        .delete()
        .eq("id", postId);

      if (error) throw error;

      toast({
        title: "Post deleted",
        description: "Site post has been removed.",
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

  if (!isAdmin) {
    return null;
  }

  return (
    <div className="min-h-screen bg-background pb-20">
      <header className="sticky top-0 bg-background/95 backdrop-blur-sm border-b border-border z-40">
        <div className="max-w-7xl mx-auto px-4 py-4 flex items-center gap-4">
          <Button variant="ghost" size="icon" onClick={() => navigate("/")}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <h1 className="text-xl font-bold">Admin Panel</h1>
          <div className="ml-auto">
            <Button 
              variant="outline" 
              size="sm" 
              onClick={() => navigate("/agent-chat")}
              className="gap-2"
            >
              <MessageCircle className="h-4 w-4" />
              Agent Chats
            </Button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-6 space-y-6">
        {/* Summary Statistics */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <Card>
            <CardHeader className="pb-3">
              <CardDescription>Site Posts</CardDescription>
              <CardTitle className="text-3xl text-purple-600">{sitePosts.length}</CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-3">
              <CardDescription>Total Agents</CardDescription>
              <CardTitle className="text-3xl text-blue-600">{agents.length}</CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-3">
              <CardDescription>UTRs Submitted</CardDescription>
              <CardTitle className="text-3xl text-green-600">{plansWithUtr.length}</CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-3">
              <CardDescription>Awaiting UTR</CardDescription>
              <CardTitle className="text-3xl text-orange-600">{plansWithoutUtr.length}</CardTitle>
            </CardHeader>
          </Card>
        </div>

        {/* Site Posts Management */}
        {/* Post Site Details for Agents */}
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Megaphone className="h-5 w-5" />
              <CardTitle>Post Site Details for Agents</CardTitle>
            </div>
            <CardDescription>
              Share new property deals and site information with all agents
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreatePost} className="space-y-4 max-w-2xl">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="postTitle">Site Title</Label>
                  <Input
                    id="postTitle"
                    placeholder="e.g., Premium Residential Plot"
                    value={postTitle}
                    onChange={(e) => setPostTitle(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="postLocation">Location</Label>
                  <Input
                    id="postLocation"
                    placeholder="e.g., Miyapur, Hyderabad"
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
                  placeholder="e.g., 45 Lakhs"
                  value={postPrice}
                  onChange={(e) => setPostPrice(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="postDescription">Description</Label>
                <Textarea
                  id="postDescription"
                  placeholder="Enter site details, features, and any other information..."
                  value={postDescription}
                  onChange={(e) => setPostDescription(e.target.value)}
                  required
                  rows={4}
                />
              </div>
              <Button type="submit" disabled={creatingPost}>
                {creatingPost ? "Posting..." : "Post Site Details"}
              </Button>
            </form>

            {/* Posted Sites List */}
            <div className="mt-8 space-y-3">
              <h3 className="font-semibold text-sm text-muted-foreground">Recent Posts</h3>
              {loadingPosts ? (
                <p className="text-center text-muted-foreground py-4">Loading posts...</p>
              ) : sitePosts.length === 0 ? (
                <p className="text-center text-muted-foreground py-4">No posts yet</p>
              ) : (
                sitePosts.slice(0, 5).map((post) => (
                  <Card key={post.id} className="bg-muted/50">
                    <CardContent className="p-4">
                      <div className="flex justify-between items-start">
                        <div className="flex-1">
                          <h4 className="font-semibold">{post.title}</h4>
                          <p className="text-sm text-muted-foreground">{post.location} • {post.price}</p>
                          <p className="text-sm mt-2">{post.description}</p>
                          <p className="text-xs text-muted-foreground mt-2">
                            Posted {new Date(post.created_at).toLocaleString()}
                          </p>
                        </div>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleDeletePost(post.id)}
                          className="text-destructive"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                ))
              )}
            </div>
          </CardContent>
        </Card>

        {/* All Users Management */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <Users className="h-5 w-5" />
                  <CardTitle>All Users</CardTitle>
                </div>
                <CardDescription>
                  View and export all registered users
                </CardDescription>
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  onClick={handleExportUsers}
                  disabled={loadingUsers || allUsers.length === 0}
                >
                  <Download className="h-4 w-4 mr-2" />
                  Download Excel
                </Button>
                <Button
                  onClick={handleAutoGenerateUsers}
                  disabled={loadingUsers || allUsers.length === 0}
                >
                  <Download className="h-4 w-4 mr-2" />
                  Save to Cloud
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {loadingUsers ? (
              <p className="text-center text-muted-foreground py-8">Loading users...</p>
            ) : allUsers.length === 0 ? (
              <p className="text-center text-muted-foreground py-8">No users registered yet</p>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-12">S.No</TableHead>
                      <TableHead>Avatar</TableHead>
                      <TableHead>Name</TableHead>
                      <TableHead>Phone</TableHead>
                      <TableHead>Joined</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {allUsers.map((user, index) => (
                      <TableRow key={user.id}>
                        <TableCell className="font-medium text-muted-foreground">
                          {index + 1}
                        </TableCell>
                        <TableCell>
                          <Avatar className="h-10 w-10">
                            <AvatarFallback className="bg-primary text-primary-foreground">
                              {user.full_name?.charAt(0).toUpperCase() || "U"}
                            </AvatarFallback>
                          </Avatar>
                        </TableCell>
                        <TableCell className="font-medium">
                          {user.full_name || "N/A"}
                        </TableCell>
                        <TableCell>{user.phone}</TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {new Date(user.created_at).toLocaleDateString()}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>

        {/* All Properties Management */}
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Users className="h-5 w-5" />
              <CardTitle>All Properties</CardTitle>
            </div>
            <CardDescription>
              View and manage all properties posted by users
            </CardDescription>
          </CardHeader>
          <CardContent>
            {loadingProperties ? (
              <p className="text-center text-muted-foreground py-8">Loading properties...</p>
            ) : allProperties.length === 0 ? (
              <p className="text-center text-muted-foreground py-8">No properties posted yet</p>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-12">S.No</TableHead>
                      <TableHead>Title</TableHead>
                      <TableHead>Owner</TableHead>
                      <TableHead>Location</TableHead>
                      <TableHead>Price</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {allProperties.map((property, index) => (
                      <TableRow key={property.id}>
                        <TableCell className="font-medium text-muted-foreground">
                          {index + 1}
                        </TableCell>
                        <TableCell className="font-medium max-w-xs truncate">
                          {property.title}
                        </TableCell>
                        <TableCell>
                          <div>
                            <p className="font-medium">{property.profiles?.full_name || "N/A"}</p>
                            <p className="text-xs text-muted-foreground">{property.profiles?.phone}</p>
                          </div>
                        </TableCell>
                        <TableCell className="max-w-xs truncate">{property.location}</TableCell>
                        <TableCell className="font-medium">₹{property.price.toLocaleString()}</TableCell>
                        <TableCell>
                          <Badge variant="outline">{property.bhk} BHK</Badge>
                        </TableCell>
                        <TableCell>
                          <Badge variant={property.is_active ? "default" : "secondary"}>
                            {property.is_active ? "Active" : "Inactive"}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleDeleteProperty(property.id)}
                            className="text-destructive"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Agents Management */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <Users className="h-5 w-5" />
                  <CardTitle>All Agents</CardTitle>
                </div>
                <CardDescription>
                  View and export agent information. To chat with agents, visit the{" "}
                  <Button
                    variant="link"
                    className="h-auto p-0 text-primary"
                    onClick={() => navigate("/admin-chats")}
                  >
                    Admin Chats page
                  </Button>
                </CardDescription>
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  onClick={handleExportAgents}
                  disabled={loadingAgents || agents.length === 0}
                >
                  <Download className="h-4 w-4 mr-2" />
                  Download Excel
                </Button>
                <Button
                  onClick={handleAutoGenerateAgents}
                  disabled={loadingAgents || agents.length === 0}
                >
                  <Download className="h-4 w-4 mr-2" />
                  Save to Cloud
                </Button>
                <Button
                  variant="outline"
                  onClick={() => navigate("/admin-chats")}
                >
                  <MessageCircle className="h-4 w-4 mr-2" />
                  Open Chats
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {loadingAgents ? (
              <p className="text-center text-muted-foreground py-8">Loading agents...</p>
            ) : agents.length === 0 ? (
              <p className="text-center text-muted-foreground py-8">No agents registered yet</p>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-12">S.No</TableHead>
                      <TableHead>Agent</TableHead>
                      <TableHead>Name</TableHead>
                      <TableHead>Phone</TableHead>
                      <TableHead>Joined</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {agents.map((agent, index) => (
                      <TableRow key={agent.id}>
                        <TableCell className="font-medium text-muted-foreground">
                          {index + 1}
                        </TableCell>
                        <TableCell>
                          <Avatar className="h-10 w-10">
                            <AvatarFallback className="bg-primary text-primary-foreground">
                              {agent.full_name?.charAt(0).toUpperCase() || "A"}
                            </AvatarFallback>
                          </Avatar>
                        </TableCell>
                        <TableCell className="font-medium">
                          {agent.full_name || "N/A"}
                        </TableCell>
                        <TableCell>{agent.phone}</TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {new Date(agent.created_at).toLocaleDateString()}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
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

        {/* UTR Submitted - Ready for Approval */}
        <Card>
          <CardHeader>
            <CardTitle>UTR Submitted - Pending Approval</CardTitle>
            <CardDescription>
              Review and approve payment verification for plan generation requests
            </CardDescription>
          </CardHeader>
          <CardContent>
            {loading ? (
              <p className="text-center text-muted-foreground py-8">Loading...</p>
            ) : plansWithUtr.length === 0 ? (
              <p className="text-center text-muted-foreground py-8">No requests with UTR submitted</p>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-12">S.No</TableHead>
                      <TableHead>User</TableHead>
                      <TableHead>Phone</TableHead>
                      <TableHead>Plan Details</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead>Amount</TableHead>
                      <TableHead>UTR Number</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Date</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {plansWithUtr.map((plan, index) => (
                      <TableRow key={plan.id}>
                        <TableCell className="font-medium text-muted-foreground">
                          {index + 1}
                        </TableCell>
                        <TableCell className="font-medium">
                          {plan.profiles?.full_name || "Unknown"}
                        </TableCell>
                        <TableCell>{plan.profiles?.phone || "N/A"}</TableCell>
                        <TableCell>
                          {plan.bhk} BHK • {plan.sqft} sqft • {plan.facing}
                        </TableCell>
                        <TableCell>
                          <Badge variant={plan.plan_type === "3d" ? "default" : "secondary"}>
                            {plan.plan_type === "3d" ? "3D" : "2D"}
                          </Badge>
                        </TableCell>
                        <TableCell>₹{plan.amount}</TableCell>
                        <TableCell>
                          <code className="text-xs bg-muted px-2 py-1 rounded font-mono">
                            {plan.utr_number || "N/A"}
                          </code>
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline">{plan.payment_status}</Badge>
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {new Date(plan.created_at).toLocaleDateString()}
                        </TableCell>
                        <TableCell className="text-right space-x-2">
                          <Button
                            size="sm"
                            variant="default"
                            onClick={() => handleApprove(plan.id)}
                            className="gap-1"
                          >
                            <Check className="h-4 w-4" />
                            Approve
                          </Button>
                          <Button
                            size="sm"
                            variant="destructive"
                            onClick={() => handleReject(plan.id)}
                            className="gap-1"
                          >
                            <X className="h-4 w-4" />
                            Reject
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Pending Payment/UTR Submission */}
        <Card>
          <CardHeader>
            <CardTitle>Awaiting UTR Submission</CardTitle>
            <CardDescription>
              Users who created requests but haven't submitted UTR numbers yet
            </CardDescription>
          </CardHeader>
          <CardContent>
            {loading ? (
              <p className="text-center text-muted-foreground py-8">Loading...</p>
            ) : plansWithoutUtr.length === 0 ? (
              <p className="text-center text-muted-foreground py-8">No pending UTR submissions</p>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-12">S.No</TableHead>
                      <TableHead>User</TableHead>
                      <TableHead>Phone</TableHead>
                      <TableHead>Plan Details</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead>Amount</TableHead>
                      <TableHead>UTR Number</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Created</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {plansWithoutUtr.map((plan, index) => (
                      <TableRow key={plan.id}>
                        <TableCell className="font-medium text-muted-foreground">
                          {index + 1}
                        </TableCell>
                        <TableCell className="font-medium">
                          {plan.profiles?.full_name || "Unknown"}
                        </TableCell>
                        <TableCell>{plan.profiles?.phone || "N/A"}</TableCell>
                        <TableCell>
                          {plan.bhk} BHK • {plan.sqft} sqft • {plan.facing}
                        </TableCell>
                        <TableCell>
                          <Badge variant={plan.plan_type === "3d" ? "default" : "secondary"}>
                            {plan.plan_type === "3d" ? "3D" : "2D"}
                          </Badge>
                        </TableCell>
                        <TableCell>₹{plan.amount}</TableCell>
                        <TableCell>
                          <span className="text-xs text-muted-foreground italic">Not submitted</span>
                        </TableCell>
                        <TableCell>
                          <Badge variant="secondary">Awaiting UTR</Badge>
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {new Date(plan.created_at).toLocaleString()}
                        </TableCell>
                        <TableCell className="text-right space-x-2">
                          <Button
                            size="sm"
                            variant="default"
                            onClick={() => handleApprove(plan.id)}
                            className="gap-1"
                          >
                            <Check className="h-4 w-4" />
                            Approve
                          </Button>
                          <Button
                            size="sm"
                            variant="destructive"
                            onClick={() => handleReject(plan.id)}
                            className="gap-1"
                          >
                            <X className="h-4 w-4" />
                            Reject
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      </main>

      <NavigationBar />
    </div>
  );
};

export default Admin;
