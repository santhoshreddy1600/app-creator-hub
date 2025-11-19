import { NavigationBar } from "@/components/NavigationBar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ArrowLeft, Sparkles } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useState } from "react";

const Architect = () => {
  const navigate = useNavigate();
  const [sqft, setSqft] = useState("");
  const [bhk, setBhk] = useState("");
  const [facing, setFacing] = useState("");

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
              <Button className="w-full gap-2" size="lg">
                <Sparkles className="h-4 w-4" />
                Generate Plan & Pay
              </Button>
            </div>
          </CardContent>
        </Card>
      </main>

      <NavigationBar />
    </div>
  );
};

export default Architect;
