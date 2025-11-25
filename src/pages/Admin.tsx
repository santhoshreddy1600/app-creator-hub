import { NavigationBar } from "@/components/NavigationBar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ArrowLeft, Check, X } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";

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
  profiles: {
    full_name: string | null;
    phone: string;
  } | null;
};

type AgentSubscription = {
  id: string;
  agent_id: string;
  amount: number;
  payment_status: string;
  utr_number: string | null;
  created_at: string;
  expires_at: string | null;
  profiles: {
    full_name: string | null;
    phone: string;
  } | null;
};

const Admin = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [plansWithUtr, setPlansWithUtr] = useState<ArchitectPlan[]>([]);
  const [plansWithoutUtr, setPlansWithoutUtr] = useState<ArchitectPlan[]>([]);
  const [agentSubsWithUtr, setAgentSubsWithUtr] = useState<AgentSubscription[]>([]);
  const [agentSubsWithoutUtr, setAgentSubsWithoutUtr] = useState<AgentSubscription[]>([]);
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);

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
      fetchPlans();
      fetchAgentSubscriptions();
    };

    checkAdminAccess();
  }, [navigate, toast]);

  const fetchAgentSubscriptions = async () => {
    try {
      const { data, error } = await supabase
        .from("agent_subscriptions")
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
      
      const withUtr = (data || []).filter(sub => sub.payment_status === "processing" && sub.utr_number);
      const withoutUtr = (data || []).filter(sub => sub.payment_status === "pending" && !sub.utr_number);
      
      setAgentSubsWithUtr(withUtr);
      setAgentSubsWithoutUtr(withoutUtr);
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Error fetching agent subscriptions",
        description: error.message,
      });
    }
  };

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
          },
        });

        if (genError) {
          let errorMessage = "Failed to generate floor plan. Please try again.";
          
          // Handle specific error types
          if (genError.message?.includes("fetch failed")) {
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
          });
        } else if (data && !data.success) {
          // Handle error from the function response body
          toast({
            variant: "destructive",
            title: "Generation failed",
            description: data.error || "An unexpected error occurred",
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

  const handleApproveAgent = async (subscriptionId: string, agentId: string) => {
    try {
      // Set expiry date to 1 week from now
      const expiresAt = new Date();
      expiresAt.setDate(expiresAt.getDate() + 7);

      // Update subscription
      const { error: subError } = await supabase
        .from("agent_subscriptions")
        .update({ 
          payment_status: "approved",
          expires_at: expiresAt.toISOString(),
        })
        .eq("id", subscriptionId);

      if (subError) throw subError;

      // Add agent role
      const { error: roleError } = await supabase
        .from("user_roles")
        .insert({
          user_id: agentId,
          role: "agent",
        });

      if (roleError && !roleError.message.includes("duplicate")) {
        throw roleError;
      }

      toast({
        title: "Agent approved",
        description: "Agent subscription activated for 1 week.",
      });

      fetchAgentSubscriptions();
    } catch (error: any) {
      let errorMessage = "Failed to approve agent. Please try again.";
      
      if (error.message?.includes("network") || error.message?.includes("fetch")) {
        errorMessage = "Network error. Please check your connection and try again.";
      } else if (error.message) {
        errorMessage = error.message;
      }

      toast({
        variant: "destructive",
        title: "Error approving agent",
        description: errorMessage,
      });
    }
  };

  const handleRejectAgent = async (subscriptionId: string) => {
    try {
      const { error } = await supabase
        .from("agent_subscriptions")
        .update({ payment_status: "rejected" })
        .eq("id", subscriptionId);

      if (error) throw error;

      toast({
        title: "Agent subscription rejected",
        description: "The subscription request has been rejected.",
      });

      fetchAgentSubscriptions();
    } catch (error: any) {
      let errorMessage = "Failed to reject subscription. Please try again.";
      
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
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-6 space-y-6">
        {/* Summary Statistics */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <Card>
            <CardHeader className="pb-3">
              <CardDescription>Architect Plans</CardDescription>
              <CardTitle className="text-3xl">{plansWithUtr.length + plansWithoutUtr.length}</CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-3">
              <CardDescription>Agent Subscriptions</CardDescription>
              <CardTitle className="text-3xl text-blue-600">{agentSubsWithUtr.length + agentSubsWithoutUtr.length}</CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-3">
              <CardDescription>UTRs Submitted</CardDescription>
              <CardTitle className="text-3xl text-green-600">{plansWithUtr.length + agentSubsWithUtr.length}</CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-3">
              <CardDescription>Awaiting UTR</CardDescription>
              <CardTitle className="text-3xl text-orange-600">{plansWithoutUtr.length + agentSubsWithoutUtr.length}</CardTitle>
            </CardHeader>
          </Card>
        </div>

        {/* Agent Subscriptions - UTR Submitted */}
        <Card>
          <CardHeader>
            <CardTitle>Agent Subscriptions - Pending Approval</CardTitle>
            <CardDescription>
              Review and approve agent subscription payments
            </CardDescription>
          </CardHeader>
          <CardContent>
            {loading ? (
              <p className="text-center text-muted-foreground py-8">Loading...</p>
            ) : agentSubsWithUtr.length === 0 ? (
              <p className="text-center text-muted-foreground py-8">No agent subscriptions with UTR submitted</p>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-12">S.No</TableHead>
                      <TableHead>Agent Name</TableHead>
                      <TableHead>Phone</TableHead>
                      <TableHead>Amount</TableHead>
                      <TableHead>UTR Number</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Date</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {agentSubsWithUtr.map((sub, index) => (
                      <TableRow key={sub.id}>
                        <TableCell className="font-medium text-muted-foreground">
                          {index + 1}
                        </TableCell>
                        <TableCell className="font-medium">
                          {sub.profiles?.full_name || "Unknown"}
                        </TableCell>
                        <TableCell>{sub.profiles?.phone || "N/A"}</TableCell>
                        <TableCell>₹{sub.amount}</TableCell>
                        <TableCell>
                          <code className="text-xs bg-muted px-2 py-1 rounded font-mono">
                            {sub.utr_number || "N/A"}
                          </code>
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline">{sub.payment_status}</Badge>
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {new Date(sub.created_at).toLocaleDateString()}
                        </TableCell>
                        <TableCell className="text-right space-x-2">
                          <Button
                            size="sm"
                            variant="default"
                            onClick={() => handleApproveAgent(sub.id, sub.agent_id)}
                            className="gap-1"
                          >
                            <Check className="h-4 w-4" />
                            Approve
                          </Button>
                          <Button
                            size="sm"
                            variant="destructive"
                            onClick={() => handleRejectAgent(sub.id)}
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

        {/* Agent Subscriptions - Awaiting UTR */}
        <Card>
          <CardHeader>
            <CardTitle>Agents - Awaiting UTR Submission</CardTitle>
            <CardDescription>
              Agent subscription requests pending payment verification
            </CardDescription>
          </CardHeader>
          <CardContent>
            {loading ? (
              <p className="text-center text-muted-foreground py-8">Loading...</p>
            ) : agentSubsWithoutUtr.length === 0 ? (
              <p className="text-center text-muted-foreground py-8">No pending agent UTR submissions</p>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-12">S.No</TableHead>
                      <TableHead>Agent Name</TableHead>
                      <TableHead>Phone</TableHead>
                      <TableHead>Amount</TableHead>
                      <TableHead>UTR Number</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Created</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {agentSubsWithoutUtr.map((sub, index) => (
                      <TableRow key={sub.id}>
                        <TableCell className="font-medium text-muted-foreground">
                          {index + 1}
                        </TableCell>
                        <TableCell className="font-medium">
                          {sub.profiles?.full_name || "Unknown"}
                        </TableCell>
                        <TableCell>{sub.profiles?.phone || "N/A"}</TableCell>
                        <TableCell>₹{sub.amount}</TableCell>
                        <TableCell>
                          <span className="text-xs text-muted-foreground italic">Not submitted</span>
                        </TableCell>
                        <TableCell>
                          <Badge variant="secondary">Awaiting UTR</Badge>
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {new Date(sub.created_at).toLocaleString()}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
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
