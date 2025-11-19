import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Heart, MapPin, Home, Maximize } from "lucide-react";
import { useState } from "react";
import { ReportDialog } from "./ReportDialog";

interface PropertyCardProps {
  id: string;
  title: string;
  price: number;
  location: string;
  bhk: number;
  sqft: number;
  image: string;
  propertyType: string;
  isFavorite?: boolean;
  onFavoriteToggle?: (id: string) => void;
  onClick?: (id: string) => void;
}

export const PropertyCard = ({
  id,
  title,
  price,
  location,
  bhk,
  sqft,
  image,
  propertyType,
  isFavorite = false,
  onFavoriteToggle,
  onClick,
}: PropertyCardProps) => {
  const [favorite, setFavorite] = useState(isFavorite);

  const handleFavorite = (e: React.MouseEvent) => {
    e.stopPropagation();
    setFavorite(!favorite);
    onFavoriteToggle?.(id);
  };

  const formatPrice = (price: number) => {
    if (price >= 10000000) {
      return `₹${(price / 10000000).toFixed(2)} Cr`;
    } else if (price >= 100000) {
      return `₹${(price / 100000).toFixed(2)} Lac`;
    }
    return `₹${price.toLocaleString()}`;
  };

  return (
    <Card 
      className="overflow-hidden hover:shadow-lg transition-shadow cursor-pointer"
      onClick={() => onClick?.(id)}
    >
      <div className="relative aspect-video">
        <img 
          src={image} 
          alt={title}
          className="w-full h-full object-cover"
        />
        <Button
          variant="ghost"
          size="icon"
          className="absolute top-2 right-2 bg-background/80 backdrop-blur-sm hover:bg-background"
          onClick={handleFavorite}
        >
          <Heart 
            className={`h-5 w-5 ${favorite ? 'fill-destructive text-destructive' : ''}`} 
          />
        </Button>
        <Badge className="absolute bottom-2 left-2 bg-background/90 text-foreground">
          {propertyType}
        </Badge>
      </div>
      <CardContent className="p-4 space-y-3">
        <div>
          <h3 className="font-semibold text-lg line-clamp-1">{title}</h3>
          <div className="flex items-center text-muted-foreground text-sm mt-1">
            <MapPin className="h-4 w-4 mr-1" />
            <span className="line-clamp-1">{location}</span>
          </div>
        </div>
        <div className="flex items-center gap-4 text-sm text-muted-foreground">
          <div className="flex items-center gap-1">
            <Home className="h-4 w-4" />
            <span>{bhk} BHK</span>
          </div>
          <div className="flex items-center gap-1">
            <Maximize className="h-4 w-4" />
            <span>{sqft} sqft</span>
          </div>
        </div>
        <div className="flex items-center justify-between pt-2 border-t">
          <p className="text-xl font-bold text-primary">{formatPrice(price)}</p>
          <div className="flex items-center gap-2">
            <ReportDialog propertyId={id} />
            <Button size="sm">View Details</Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
};
