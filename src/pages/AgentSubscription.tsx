import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { ArrowLeft, CheckCircle } from "lucide-react";
import paymentQR from "@/assets/payment-qr-agent.jpeg";

const AgentSubscription = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);
  const [utrNumber, setUtrNumber] = useState("");
  const [subscriptionId, setSubscriptionId] = useState<string | null>(null);
  const [hasActiveSubscription, setHasActiveSubscription] = useState(false);
  const [currentUser, setCurrentUser] = useState<any>(null);

  useEffect(() => {
    checkUserAndSubscription();
  }, []);

  const checkUserAndSubscription = async () => {
    const { data: { session } } = await supabase.auth.getSession();
    
    if (!session) {
      toast({
        variant: "destructive",
        title: "Authentication required",
        description: "Please sign in to become an agent.",
      });
      navigate("/auth");
      return;
    }

    setCurrentUser(session.user);

    // Check for active agent role
    const { data: roles } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", session.user.id)
      .eq("role", "agent")
      .maybeSingle();

    if (roles) {
      setHasActiveSubscription(true);
      return;
    }

    // Check for pending subscription
    const { data: existingSub } = await supabase
      .from("agent_subscriptions")
      .select("*")
      .eq("agent_id", session.user.id)
      .in("payment_status", ["pending", "processing"])
      .order("created_at", { ascending: false })
      .maybeSingle();

    if (existingSub) {
      setSubscriptionId(existingSub.id);
      if (existingSub.utr_number) {
        setUtrNumber(existingSub.utr_number);
      }
    }
  };

  const handleCreateSubscription = async () => {
    if (!currentUser) return;

    setLoading(true);
    try {
      const { data, error } = await supabase
        .from("agent_subscriptions")
        .insert({
          agent_id: currentUser.id,
          payment_status: "pending",
          amount: 200,
        })
        .select()
        .single();

      if (error) throw error;

      setSubscriptionId(data.id);
      toast({
        title: "Subscription Created",
        description: "Please complete the payment and submit UTR number.",
      });
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Error",
        description: error.message,
      });
    } finally {
      setLoading(false);
    }
  };

  const handleSubmitUTR = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subscriptionId || !utrNumber) return;

    // Validate UTR is 12 digits
    if (!/^\d{12}$/.test(utrNumber)) {
      toast({
        variant: "destructive",
        title: "Invalid UTR",
        description: "UTR number must be exactly 12 digits.",
      });
      return;
    }

    setLoading(true);
    try {
      const { error } = await supabase
        .from("agent_subscriptions")
        .update({
          utr_number: utrNumber,
          payment_status: "processing",
        })
        .eq("id", subscriptionId);

      if (error) throw error;

      toast({
        title: "UTR Submitted",
        description: "Your payment is under review. You'll be notified once approved.",
      });

      // Notify admin (optional - you can create an edge function for this)
      await supabase.functions.invoke("notify-admin-utr", {
        body: {
          subscriptionId,
          utrNumber,
          userId: currentUser?.id,
          type: "agent",
        },
      });

      setTimeout(() => {
        navigate("/agent-dashboard");
      }, 2000);
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Error",
        description: error.message,
      });
    } finally {
      setLoading(false);
    }
  };

  if (hasActiveSubscription) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-muted p-4">
        <Card className="w-full max-w-md text-center">
          <CardHeader>
            <div className="flex justify-center mb-4">
              <CheckCircle className="h-16 w-16 text-green-600" />
            </div>
            <CardTitle>You're Already an Agent!</CardTitle>
            <CardDescription>
              You have an active agent subscription. Start exploring properties!
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button onClick={() => navigate("/agent-dashboard")} className="w-full">
              Go to Agent Dashboard
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-muted">
      <header className="sticky top-0 bg-background/95 backdrop-blur-sm border-b border-border z-40">
        <div className="max-w-3xl mx-auto px-4 py-4 flex items-center gap-4">
          <Button variant="ghost" size="icon" onClick={() => navigate("/agent-auth")}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <h1 className="text-xl font-bold">Agent Subscription</h1>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 py-8">
        <Card>
          <CardHeader>
            <CardTitle>Become a Property Agent</CardTitle>
            <CardDescription>
              Subscribe for ₹200 per week to get agent access and list unlimited properties
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {/* Payment QR Code */}
            <div className="bg-muted/50 p-6 rounded-lg text-center space-y-4">
              <h3 className="font-semibold text-lg">Step 1: Make Payment</h3>
              <div className="flex justify-center">
                <img 
                  src={paymentQR} 
                  alt="Payment QR Code" 
                  className="w-full max-w-sm rounded-lg border"
                />
              </div>
              <div className="space-y-2">
                <p className="text-sm text-muted-foreground">Scan with any UPI app to pay</p>
                <p className="font-semibold text-xl">Amount: ₹200.00</p>
              </div>
            </div>

            {/* UTR Submission Form */}
            <div className="space-y-4">
              <h3 className="font-semibold text-lg">Step 2: Submit UTR Number</h3>
              
              {!subscriptionId ? (
                <Button 
                  onClick={handleCreateSubscription} 
                  disabled={loading}
                  className="w-full"
                >
                  {loading ? "Creating..." : "I've Made the Payment"}
                </Button>
              ) : (
                <form onSubmit={handleSubmitUTR} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="utr">UTR Number (12 digits)</Label>
                    <Input
                      id="utr"
                      type="text"
                      placeholder="Enter 12-digit UTR number"
                      value={utrNumber}
                      onChange={(e) => {
                        const value = e.target.value.replace(/\D/g, "");
                        if (value.length <= 12) {
                          setUtrNumber(value);
                        }
                      }}
                      maxLength={12}
                      required
                      disabled={loading}
                    />
                    <p className="text-xs text-muted-foreground">
                      You can find the UTR number in your UPI app's transaction details
                    </p>
                  </div>

                  <Button type="submit" disabled={loading || utrNumber.length !== 12} className="w-full">
                    {loading ? "Submitting..." : "Submit UTR & Complete"}
                  </Button>
                </form>
              )}
            </div>

            {/* Benefits */}
            <div className="bg-primary/5 p-4 rounded-lg space-y-2">
              <h4 className="font-semibold">Agent Benefits:</h4>
              <ul className="text-sm space-y-1 text-muted-foreground">
                <li>✓ List unlimited properties for one week</li>
                <li>✓ Access to property management dashboard</li>
                <li>✓ Direct buyer communication</li>
                <li>✓ Priority listing visibility</li>
              </ul>
            </div>
          </CardContent>
        </Card>
      </main>
    </div>
  );
};

export default AgentSubscription;
