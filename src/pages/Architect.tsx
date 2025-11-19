import { NavigationBar } from "@/components/NavigationBar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ArrowLeft, Sparkles, Download } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import paymentQR from "@/assets/payment-qr.jpeg";

const Architect = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [sqft, setSqft] = useState("");
  const [bhk, setBhk] = useState("");
  const [facing, setFacing] = useState("");
  const [showPayment, setShowPayment] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [generatedPlan, setGeneratedPlan] = useState("");
  const [currentPlanId, setCurrentPlanId] = useState<string | null>(null);

  useEffect(() => {
    const checkAuth = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        toast({
          variant: "destructive",
          title: "Authentication required",
          description: "Please sign in to access AI house plans.",
        });
        navigate("/auth");
      }
    };
    
    checkAuth();
  }, [navigate, toast]);

  const handleGeneratePlan = async () => {
    if (!sqft || !bhk || !facing) {
      toast({
        variant: "destructive",
        title: "Missing information",
        description: "Please fill in all fields",
      });
      return;
    }

    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Not authenticated");

      // Create plan record
      const { data: planData, error: planError } = await supabase
        .from("architect_plans")
        .insert({
          user_id: user.id,
          sqft: parseInt(sqft),
          bhk: parseInt(bhk),
          facing,
          payment_status: "pending",
        })
        .select()
        .single();

      if (planError) throw planError;

      setCurrentPlanId(planData.id);
      setShowPayment(true);
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Error",
        description: error.message,
      });
    }
  };

  const handlePaymentConfirmed = async () => {
    if (!currentPlanId) return;

    setGenerating(true);
    setShowPayment(false);

    toast({
      title: "Generating your plan...",
      description: "This will take about a minute. Please wait.",
    });

    try {
      // Wait for 1 minute as requested
      await new Promise(resolve => setTimeout(resolve, 60000));

      const { data, error } = await supabase.functions.invoke("generate-house-plan", {
        body: {
          planId: currentPlanId,
          sqft: parseInt(sqft),
          bhk: parseInt(bhk),
          facing,
        },
      });

      if (error) throw error;

      setGeneratedPlan(data.plan);
      toast({
        title: "Plan generated!",
        description: "Your custom house plan is ready.",
      });
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Generation failed",
        description: error.message,
      });
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="min-h-screen bg-background pb-20">
      <header className="sticky top-0 bg-background/95 backdrop-blur-sm border-b border-border z-40">
        <div className="max-w-lg mx-auto px-4 py-4 flex items-center gap-4">
          <Button variant="ghost" size="icon" onClick={() => navigate("/")}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-primary" />
            <h1 className="text-xl font-bold">AI House Plans</h1>
          </div>
        </div>
      </header>

      <main className="max-w-lg mx-auto px-4 py-6">
        <Card>
          <CardHeader>
            <CardTitle>Generate Your House Plan</CardTitle>
            <CardDescription>
              Get an AI-generated architectural plan for ₹100
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="sqft">Square Feet (SFT)</Label>
              <Input
                id="sqft"
                type="number"
                placeholder="Enter square feet"
                value={sqft}
                onChange={(e) => setSqft(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="bhk">BHK</Label>
              <Select value={bhk} onValueChange={setBhk}>
                <SelectTrigger>
                  <SelectValue placeholder="Select BHK" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="1">1 BHK</SelectItem>
                  <SelectItem value="2">2 BHK</SelectItem>
                  <SelectItem value="3">3 BHK</SelectItem>
                  <SelectItem value="4">4 BHK</SelectItem>
                  <SelectItem value="5">5+ BHK</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="facing">Direction</Label>
              <Select value={facing} onValueChange={setFacing}>
                <SelectTrigger>
                  <SelectValue placeholder="Select facing direction" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="north">North</SelectItem>
                  <SelectItem value="south">South</SelectItem>
                  <SelectItem value="east">East</SelectItem>
                  <SelectItem value="west">West</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="pt-4 border-t">
              <div className="flex items-center justify-between mb-4">
                <span className="text-sm text-muted-foreground">Plan Cost</span>
                <span className="text-xl font-bold">₹100</span>
              </div>
              <Button 
                className="w-full gap-2" 
                size="lg"
                onClick={handleGeneratePlan}
                disabled={generating}
              >
                <Sparkles className="h-4 w-4" />
                {generating ? "Generating..." : "Generate Plan & Pay"}
              </Button>
            </div>

            {generatedPlan && (
              <div className="pt-4 border-t space-y-4">
                <h3 className="font-semibold">Your Generated Plan:</h3>
                <p className="text-sm text-muted-foreground">
                  {bhk} BHK • {sqft} sq ft • {facing} Facing
                </p>
                <div className="relative w-full aspect-square bg-muted rounded-lg overflow-hidden">
                  <img 
                    src={generatedPlan} 
                    alt="Generated house plan with directional indicators"
                    className="w-full h-full object-contain"
                  />
                </div>
                <div className="flex gap-2">
                  <Button 
                    onClick={() => {
                      const a = document.createElement('a');
                      a.href = generatedPlan;
                      a.download = `house-plan-${bhk}BHK-${sqft}sqft-${facing}.png`;
                      a.click();
                    }}
                    className="flex-1 gap-2"
                    variant="outline"
                  >
                    <Download className="h-4 w-4" />
                    Download
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => window.open(generatedPlan, '_blank')}
                    className="flex-1"
                  >
                    View Full Size
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </main>

      <Dialog open={showPayment} onOpenChange={setShowPayment}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Complete Payment</DialogTitle>
            <DialogDescription>
              Scan the QR code to pay ₹100 via any UPI app
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col items-center space-y-4 py-4">
            <img 
              src={paymentQR} 
              alt="Payment QR Code" 
              className="w-64 h-64 object-contain rounded-lg border"
            />
            <div className="text-center space-y-2">
              <p className="text-sm font-medium">UPI ID: santhoshreddy01600@okicici</p>
              <p className="text-xs text-muted-foreground">Amount: ₹100</p>
            </div>
            <Button 
              className="w-full" 
              onClick={handlePaymentConfirmed}
            >
              I've Completed Payment
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <NavigationBar />
    </div>
  );
};

export default Architect;
